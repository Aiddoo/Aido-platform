import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createLunchNudgeNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { RECIPIENT_ACTIVITY_MAX_DAYS } from "../../domain/recipient-activity.constants.js";
import {
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "../../domain/recipient-activity.domain-service.js";
import type { ScheduledReminderReaderPort } from "../ports/scheduled-reminder.reader.port.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { LunchNudgeUserReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface LunchNudgeStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<ScheduledReminderReaderPort, "listLunchNudgeUsers">;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/** 앱을 쓰는 중이지만 오늘은 아직 열지 않은 사람 가운데, 오늘 할 일을 하나도 끝내지 않은 사람에게 12:30에 보낸다. 프리미엄이 고른 시각은 받지 않는다 */
export class SendLunchNudgeUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: LunchNudgeStrategyDependencies;

  constructor(dependencies: LunchNudgeStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today, tomorrow } = timezoneContext;
    const lastUse = lastUseRangeWithin(timezones, today, {
      min: 1,
      max: RECIPIENT_ACTIVITY_MAX_DAYS.ACTIVE_AFTER_LAST_USE,
    });
    if (lastUse == null) {
      return { sent: 0 };
    }

    const sent = await sendRecipientPages(
      readRecipientPages(
        (page) =>
          this.#dependencies.reader.listLunchNudgeUsers(
            { timezones, today, tomorrow, lastUse },
            page,
          ),
        ({ id }) => id,
      ),
      (users) => this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.LUNCH_NUDGE_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    users: readonly LunchNudgeUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    const targets = users.filter((user) => {
      const { state, daysSinceLastUse } = recipientActivityStatusOf(user, today);
      return state === "active" && daysSinceLastUse > 0;
    });
    if (targets.length === 0) {
      return 0;
    }

    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: targets.map((u) => UserId.reconstitute(u.id)),
        type: "LUNCH_NUDGE",
        notificationDate: today,
      });

    const filteredUsers = targets.filter((u) => !alreadyNotified.has(u.id));

    if (filteredUsers.length === 0) {
      return 0;
    }

    const localeOf = await this.#dependencies.preferenceReader.getUserLocales(
      filteredUsers.map((u) => UserId.reconstitute(u.id)),
    );
    const notifications = filteredUsers.map((user) => {
      const message = createLunchNudgeNotificationMessage({
        translator: this.#dependencies.translator,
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
