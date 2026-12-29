import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createMonthlyReportNotificationMessage } from "../../../shared/application/messages/system-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import type { ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { UserIdReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface MonthlyReportStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<ScheduledReminderReaderPort, "listMonthlyReportRecipients">;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendMonthlyReportUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: MonthlyReportStrategyDependencies;

  constructor(dependencies: MonthlyReportStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today } = timezoneContext;
    const monthAgo = today.subtract({ months: 1 });

    const sent = await sendRecipientPages(
      readRecipientPages(
        (page) =>
          this.#dependencies.reader.listMonthlyReportRecipients(
            { timezones, periodStart: monthAgo, periodEnd: today },
            page,
          ),
        ({ id }) => id,
      ),
      (users) => this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.MONTHLY_REPORT_SENT,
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
        type: "MONTHLY_REPORT",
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
      const message = createMonthlyReportNotificationMessage({
        translator: this.#dependencies.translator,
        locale: localeOf(user.id),
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.MONTHLY_REPORT,
          recipientId: user.id,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: user.id,
        type: "MONTHLY_REPORT" as const,
        purpose: "SCHEDULED_SERVICE" as const,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.MONTHLY_REPORT,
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
