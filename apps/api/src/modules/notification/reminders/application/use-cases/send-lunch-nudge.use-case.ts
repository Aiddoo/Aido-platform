import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import { createLunchNudgeNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { readRecipientPages } from "../ports/recipient-page.port.js";
import { type ScheduledReminderReaderPort } from "../ports/scheduled-reminder-reader.port.js";
import { type SchedulerPreferenceReaderPort } from "../ports/scheduler-preference-reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { UserIdReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface LunchNudgeStrategyDependencies {
  readonly reader: Pick<ScheduledReminderReaderPort, "listLunchNudgeUsers">;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/** 오늘 할 일이 있는데 하나도 끝내지 않은 사람에게 12:30에 보낸다. 프리미엄이 고른 시각은 받지 않는다 */
export class SendLunchNudgeUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: LunchNudgeStrategyDependencies;

  constructor(dependencies: LunchNudgeStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today, tomorrow } = timezoneContext;

    // 오늘 할일이 있지만 완료가 0개인 유저 조회
    let sent = 0;
    for await (const users of readRecipientPages(
      (page) => this.#dependencies.reader.listLunchNudgeUsers({ timezones, today, tomorrow }, page),
      ({ id }) => id,
    )) {
      sent += await this.#sendPage(users, today);
    }
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.LUNCH_NUDGE_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(users: readonly UserIdReadModel[], today: Temporal.PlainDate): Promise<number> {
    // 중복 방지
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: users.map((u) => UserId.reconstitute(u.id)),
        type: "LUNCH_NUDGE",
        notificationDate: today,
      });

    const filteredUsers = users.filter((u) => !alreadyNotified.has(u.id));

    if (filteredUsers.length === 0) {
      return 0;
    }

    const localeOf = await this.#dependencies.preferenceReader.getUserLocales(
      filteredUsers.map((u) => UserId.reconstitute(u.id)),
    );
    const notifications = filteredUsers.map((user) => {
      const message = createLunchNudgeNotificationMessage({
        locale: localeOf(user.id),
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.LUNCH_NUDGE,
          recipientId: user.id,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: user.id,
        type: "LUNCH_NUDGE" as const,
        purpose: "ENGAGEMENT" as const,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.LUNCH_NUDGE,
        variantId: message.variantId,
        title: message.title,
        body: message.body,
        copyKey: message.copyKey,
        copyFacts: message.copyFacts,
        notificationDate: today,
      };
    });

    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }
}
