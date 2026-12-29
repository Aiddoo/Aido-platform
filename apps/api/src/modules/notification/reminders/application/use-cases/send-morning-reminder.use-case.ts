import { USER_PREFERENCE_DEFAULTS } from "@aido/api/vocabulary";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { decideMorningReminder } from "../../domain/daily-reminder.domain-service.js";
import {
  isReminderTimeDue,
  localTimeOf,
  type TimezoneContext,
} from "../../domain/local-clock.domain-service.js";
import { RESTING_FIRST_DAY } from "../../domain/recipient-activity.constants.js";
import {
  hasUsedAppRecently,
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "../../domain/recipient-activity.domain-service.js";
import { toMorningReminderNotification } from "../daily-reminder-notification.mapper.js";
import type { ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { MorningReminderUserReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface MorningReminderStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    ScheduledReminderReaderPort,
    "listFreeMorningReminderUsers" | "listPremiumMorningReminderUsers"
  >;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendMorningReminderUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: MorningReminderStrategyDependencies;

  constructor(dependencies: MorningReminderStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, localHour, localMinute, today } = timezoneContext;

    const sent = await sendRecipientPages(this.#recipientPages(timezoneContext), (users) =>
      this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.MORNING_REMINDER_SENT,
        timezones,
        localHour,
        localMinute,
        count: sent,
      });
    }
    return { sent };
  }

  async *#recipientPages(
    timezoneContext: TimezoneContext,
  ): AsyncGenerator<readonly MorningReminderUserReadModel[]> {
    const { timezones, reminderTimes, userId, today, tomorrow } = timezoneContext;
    const { reader } = this.#dependencies;
    // 쉬는 첫날 아침에 쉼 안내 한 번을 보내고 그 뒤로는 읽지 않는다
    const lastUse = lastUseRangeWithin(timezones, today, { min: 0, max: RESTING_FIRST_DAY });
    if (lastUse == null) {
      return;
    }
    const daily = { timezones, today, tomorrow, lastUse, localTime: localTimeOf(timezoneContext) };

    // 프리미엄 사용자: 커스텀 시간에 리마인더 발송
    // 가을 DST로 두 번째 오는 시각처럼 울릴 시각이 없는 분은 조회하지 않는다
    if (reminderTimes.length > 0) {
      const params = {
        ...daily,
        times: reminderTimes,
        userId: userId == null ? undefined : UserId.reconstitute(userId),
      };
      yield* readRecipientPages(
        (page) => reader.listPremiumMorningReminderUsers(params, page),
        ({ id }) => id,
      );
    }

    // 무료 사용자: 고정 시간(08:00)에만 리마인더 발송 (catch-up 핸들러에서는 스킵)
    const defaultHour = USER_PREFERENCE_DEFAULTS.MORNING_REMINDER_HOUR;
    const defaultMinute = USER_PREFERENCE_DEFAULTS.MORNING_REMINDER_MINUTE;
    const isFreeReminderTime = isReminderTimeDue(timezoneContext, {
      hour: defaultHour,
      minute: defaultMinute,
    });

    if (!userId && isFreeReminderTime) {
      yield* readRecipientPages(
        (page) => reader.listFreeMorningReminderUsers(daily, page),
        ({ id }) => id,
      );
    }
  }

  async #sendPage(
    users: readonly MorningReminderUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    const now = this.#dependencies.clock.now();
    const candidates = users.flatMap((user) => {
      if (hasUsedAppRecently(user.lastActiveAt, now)) {
        return [];
      }
      const briefing = decideMorningReminder({
        status: recipientActivityStatusOf(user, today),
        today: user.today,
        leftoverCount: user.leftoverCount,
      });
      return briefing == null ? [] : [{ user, briefing }];
    });
    if (candidates.length === 0) {
      return 0;
    }

    // 중복 방지: 이미 오늘 아침 리마인더를 받은 사용자 제외
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: candidates.map(({ user }) => UserId.reconstitute(user.id)),
        type: "MORNING_REMINDER",
        notificationDate: today,
      });
    const notifications = candidates
      .filter(({ user }) => !alreadyNotified.has(user.id))
      .map(({ user, briefing }) =>
        toMorningReminderNotification(user, briefing, {
          today,
          translator: this.#dependencies.translator,
        }),
      );
    if (notifications.length === 0) {
      return 0;
    }

    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }
}
