import { USER_PREFERENCE_DEFAULTS } from "@aido/api/vocabulary";

import { computeEffectiveStreak } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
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
import type { ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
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
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly clock: Pick<ClockPort, "now">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export interface EveningReminderRecipient {
  readonly userId: string;
  readonly timezone: string;
}

type EnqueuePageDigests = (recipients: readonly EveningReminderRecipient[]) => Promise<void>;

export class SendEveningReminderUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: EveningReminderStrategyDependencies;

  constructor(dependencies: EveningReminderStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    timezoneContext: TimezoneContext,
    enqueueDigests?: EnqueuePageDigests,
  ): Promise<{ sent: number }> {
    const { timezones, localHour, localMinute, today } = timezoneContext;

    const sent = await sendRecipientPages(this.#recipientPages(timezoneContext), (users) =>
      this.#sendPage(users, today, enqueueDigests),
    );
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
    enqueueDigests?: EnqueuePageDigests,
  ): Promise<number> {
    const now = this.#dependencies.clock.now();
    const targets = users.filter((user) => !hasUsedAppRecently(user.lastActiveAt, now));
    if (targets.length === 0) {
      return 0;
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
      return 0;
    }

    const notifications = sending.map(({ user, briefing }) =>
      toEveningReminderNotification(user, briefing, {
        today,
        translator: this.#dependencies.translator,
      }),
    );
    // 알림만 남으면 재시도 때 수신 이력에 막혀 이 묶음의 요약을 예약할 수 없다.
    return this.#dependencies.unitOfWork.run(async () => {
      const { count } = await this.#dependencies.notificationPublisher.execute(notifications);
      if (count > 0) {
        await enqueueDigests?.(
          sending.map(({ user }) => ({ userId: user.id, timezone: user.timezone })),
        );
      }
      return count;
    });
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
