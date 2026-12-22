import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import { createWeeklyReportNotificationMessage } from "../../../shared/application/messages/system-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { readRecipientPages } from "../ports/recipient-page.port.js";
import { type ScheduledReminderReaderPort } from "../ports/scheduled-reminder-reader.port.js";
import { type SchedulerPreferenceReaderPort } from "../ports/scheduler-preference-reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { UserIdReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface WeeklyReportStrategyDependencies {
  readonly reader: Pick<ScheduledReminderReaderPort, "listWeeklyReportRecipients">;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendWeeklyReportUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: WeeklyReportStrategyDependencies;

  constructor(dependencies: WeeklyReportStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today } = timezoneContext;
    const weekAgo = today.subtract({ days: 7 });

    // 오케스트레이터가 월요일 09:00에만 호출 → 프리미엄 유저 대상
    let sent = 0;
    for await (const users of readRecipientPages(
      (page) =>
        this.#dependencies.reader.listWeeklyReportRecipients(
          { timezones, periodStart: weekAgo, periodEnd: today },
          page,
        ),
      ({ id }) => id,
    )) {
      sent += await this.#sendPage(users, today);
    }
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.WEEKLY_REPORT_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(users: readonly UserIdReadModel[], today: Temporal.PlainDate): Promise<number> {
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: users.map((u) => UserId.reconstitute(u.id)),
        type: "WEEKLY_REPORT",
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
      const message = createWeeklyReportNotificationMessage({
        locale: localeOf(user.id),
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.WEEKLY_REPORT,
          recipientId: user.id,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: user.id,
        type: "WEEKLY_REPORT" as const,
        purpose: "SCHEDULED_SERVICE" as const,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.WEEKLY_REPORT,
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
