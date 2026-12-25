import { USER_PREFERENCE_DEFAULTS } from "@aido/api/vocabulary";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import {
  createMorningNoTodoNotificationMessage,
  createMorningReminderNotificationMessage,
} from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { resolveRecipientLocale } from "../../../shared/domain/recipient-locale.domain-service.js";
import {
  isReminderTimeDue,
  type TimezoneContext,
} from "../../domain/local-clock.domain-service.js";
import { readRecipientPages, sendRecipientPages } from "../ports/recipient-page.port.js";
import { type ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { ReminderCountUserReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface MorningReminderStrategyDependencies {
  readonly reader: Pick<
    ScheduledReminderReaderPort,
    "listFreeMorningReminderUsers" | "listPremiumMorningReminderUsers"
  >;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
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
  ): AsyncGenerator<readonly ReminderCountUserReadModel[]> {
    const { timezones, reminderTimes, userId, today, tomorrow } = timezoneContext;
    const { reader } = this.#dependencies;

    // 프리미엄 사용자: 커스텀 시간에 리마인더 발송
    // 가을 DST로 두 번째 오는 시각처럼 울릴 시각이 없는 분은 조회하지 않는다
    if (reminderTimes.length > 0) {
      const params = {
        timezones,
        times: reminderTimes,
        today,
        tomorrow,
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
        (page) => reader.listFreeMorningReminderUsers({ timezones, today, tomorrow }, page),
        ({ id }) => id,
      );
    }
  }

  async #sendPage(
    users: readonly ReminderCountUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    // 중복 방지: 이미 오늘 아침 리마인더를 받은 사용자 제외
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: users.map((u) => UserId.reconstitute(u.id)),
        type: "MORNING_REMINDER",
        notificationDate: today,
      });

    const filteredUsers = users.filter((u) => !alreadyNotified.has(u.id));

    if (filteredUsers.length === 0) {
      return 0;
    }

    const notifications = filteredUsers.map((user) => toMorningReminderNotification(user, today));

    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }
}

function toMorningReminderNotification(
  user: ReminderCountUserReadModel,
  today: Temporal.PlainDate,
) {
  const count = user._count.todos;
  const locale = resolveRecipientLocale({
    storedLocale: user.preference?.locale ?? null,
    lastRequestLocale: null,
  });
  const variantContext = {
    campaignKey: SCHEDULER_CAMPAIGN_KEY.MORNING_REMINDER,
    recipientId: user.id,
    occurrenceKey: today.toString(),
  };
  const message =
    count > 0
      ? createMorningReminderNotificationMessage({ count, locale, variantContext })
      : createMorningNoTodoNotificationMessage({ locale, variantContext });

  return {
    userId: user.id,
    type: "MORNING_REMINDER" as const,
    purpose: "SCHEDULED_SERVICE" as const,
    campaignKey: SCHEDULER_CAMPAIGN_KEY.MORNING_REMINDER,
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    notificationDate: today,
  };
}
