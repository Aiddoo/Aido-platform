import { USER_PREFERENCE_DEFAULTS } from "@aido/api/vocabulary";

import { computeEffectiveStreak } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import {
  decideEveningReminder,
  type EveningReminderBriefing,
} from "../../domain/daily-reminder.domain-service.js";
import {
  isReminderTimeDue,
  localTimeOf,
  type TimezoneContext,
} from "../../domain/local-clock.domain-service.js";
import { RECIPIENT_ACTIVITY_MAX_DAYS } from "../../domain/recipient-activity.constants.js";
import {
  hasUsedAppRecently,
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "../../domain/recipient-activity.domain-service.js";
import { toEveningReminderNotification } from "../daily-reminder-notification.mapper.js";
import { type ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { EveningReminderUserReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface EveningReminderStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    ScheduledReminderReaderPort,
    "listFreeEveningReminderUsers" | "listPremiumEveningReminderUsers"
  >;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export interface EveningReminderRecipient {
  readonly userId: string;
  readonly timezone: string;
}

export class SendEveningReminderUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: EveningReminderStrategyDependencies;

  constructor(dependencies: EveningReminderStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  // 뒤 묶음이 실패해도 앞 묶음의 후속 작업이 남도록 묶음을 보낼 때마다 onPageSent로 알린다
  async execute(
    timezoneContext: TimezoneContext,
    onPageSent?: (recipients: readonly EveningReminderRecipient[]) => void,
  ): Promise<{ sent: number }> {
    const { timezones, localHour, localMinute, today } = timezoneContext;

    const sent = await sendRecipientPages(this.#recipientPages(timezoneContext), async (users) => {
      const recipients = await this.#sendPage(users, today);
      if (recipients.length > 0) {
        onPageSent?.(recipients);
      }
      return recipients.length;
    });
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.EVENING_REMINDER_SENT,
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
  ): AsyncGenerator<readonly EveningReminderUserReadModel[]> {
    const { timezones, reminderTimes, userId, today, tomorrow } = timezoneContext;
    const { reader } = this.#dependencies;
    const lastUse = lastUseRangeWithin(timezones, today, {
      min: 0,
      max: RECIPIENT_ACTIVITY_MAX_DAYS.FADING_AFTER_LAST_USE,
    });
    if (lastUse == null) {
      return;
    }
    const daily = { timezones, today, tomorrow, lastUse, localTime: localTimeOf(timezoneContext) };

    // 가을 DST로 두 번째 오는 시각처럼 울릴 시각이 없는 분은 조회하지 않는다
    if (reminderTimes.length > 0) {
      const params = {
        ...daily,
        times: reminderTimes,
        userId: userId == null ? undefined : UserId.reconstitute(userId),
      };
      yield* readRecipientPages(
        (page) => reader.listPremiumEveningReminderUsers(params, page),
        ({ id }) => id,
      );
    }

    // 무료 사용자: 고정 시간(19:00)에만 발송
    const defaultHour = USER_PREFERENCE_DEFAULTS.EVENING_REMINDER_HOUR;
    const defaultMinute = USER_PREFERENCE_DEFAULTS.EVENING_REMINDER_MINUTE;
    const isFreeReminderTime = isReminderTimeDue(timezoneContext, {
      hour: defaultHour,
      minute: defaultMinute,
    });

    if (!userId && isFreeReminderTime) {
      yield* readRecipientPages(
        (page) => reader.listFreeEveningReminderUsers(daily, page),
        ({ id }) => id,
      );
    }
  }

  async #sendPage(
    users: readonly EveningReminderUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<EveningReminderRecipient[]> {
    const now = this.#dependencies.clock.now();
    const targets = users.filter((user) => !hasUsedAppRecently(user.lastActiveAt, now));
    if (targets.length === 0) {
      return [];
    }

    const userIds = targets.map(({ id }) => UserId.reconstitute(id));
    const { notificationHistoryReader } = this.#dependencies;
    const [alreadyNotified, alreadyWarned] = await Promise.all([
      notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds,
        type: "EVENING_REMINDER",
        notificationDate: today,
      }),
      // 저녁 시각을 늦게 고른 사람은 연속 위기 알림을 먼저 받았을 수 있다. 같은 말을 되풀이하지 않는다
      notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds,
        type: "STREAK_AT_RISK",
        notificationDate: today,
      }),
    ]);

    const sending = targets.flatMap((user) => {
      if (alreadyNotified.has(user.id)) {
        return [];
      }
      const briefing = briefingOf(user, today, { isStreakWarned: alreadyWarned.has(user.id) });
      return briefing == null ? [] : [{ user, briefing }];
    });
    if (sending.length === 0) {
      return [];
    }

    await this.#dependencies.notificationPublisher.execute(
      sending.map(({ user, briefing }) =>
        toEveningReminderNotification(user, briefing, {
          today,
          translator: this.#dependencies.translator,
        }),
      ),
    );
    return sending.map(({ user }) => ({ userId: user.id, timezone: user.timezone }));
  }
}

function briefingOf(
  user: EveningReminderUserReadModel,
  today: Temporal.PlainDate,
  { isStreakWarned }: { readonly isStreakWarned: boolean },
): EveningReminderBriefing | null {
  const { totalCount, openCount } = user.today;
  const { streak, isAtRisk } = computeEffectiveStreak({
    currentStreak: user.preference.currentStreak,
    lastCompletedDate: user.preference.lastCompletedDate,
    todosCompleted: totalCount - openCount,
    todosTotal: totalCount,
    today,
  });
  return decideEveningReminder({
    status: recipientActivityStatusOf(user, today),
    today: user.today,
    tomorrow: user.tomorrow,
    streak,
    isStreakAtRisk: isAtRisk && !isStreakWarned,
  });
}
