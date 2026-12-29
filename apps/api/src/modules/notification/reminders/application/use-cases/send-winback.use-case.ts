import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import type { NotificationRendering } from "../../../shared/application/messages/notification-copy-catalog.messages.js";
import { createWinbackNotificationMessage } from "../../../shared/application/messages/system-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { WINBACK_DAYS } from "../../domain/recipient-activity.constants.js";
import {
  lastUseRangeWithin,
  recipientActivityStatusOf,
} from "../../domain/recipient-activity.domain-service.js";
import {
  resolveWinbackStage,
  type WinbackStageName,
} from "../../domain/winback-stage.domain-service.js";
import type { ReEngagementReaderPort } from "../ports/re-engagement.reader.port.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { WinbackUserReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface WinbackStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<ReEngagementReaderPort, "listWinbackUsers">;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds" | "listWinbackStagesSince"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendWinbackUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: WinbackStrategyDependencies;

  constructor(dependencies: WinbackStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today } = timezoneContext;
    const lastUse = lastUseRangeWithin(timezones, today, {
      min: WINBACK_DAYS.FIRST,
      max: WINBACK_DAYS.LAST,
    });
    if (lastUse == null) {
      return { sent: 0 };
    }

    const sent = await sendRecipientPages(
      readRecipientPages(
        (page) => this.#dependencies.reader.listWinbackUsers({ timezones, lastUse }, page),
        ({ id }) => id,
      ),
      (users) => this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.WINBACK_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    users: readonly WinbackUserReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    const checks = toWinbackChecks(users, today);
    if (checks.length === 0) {
      return 0;
    }

    // 오늘 WINBACK 중복 방지
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: checks.map(({ userId }) => UserId.reconstitute(userId)),
        type: "WINBACK",
        notificationDate: today,
      });

    const newChecks = checks.filter(({ userId }) => !alreadyNotified.has(userId));
    if (newChecks.length === 0) {
      return 0;
    }

    // 단계는 쉬는 동안 한 번씩이다. 마지막 활동 뒤 받은 단계를 한 번에 읽는다
    const sentStages = await this.#dependencies.notificationHistoryReader.listWinbackStagesSince({
      recipients: newChecks.map(({ userId, lastUsedAt }) => ({
        userId: UserId.reconstitute(userId),
        since: lastUsedAt,
      })),
    });
    const activeChecks = newChecks.filter(
      ({ userId, stage }) => sentStages.get(userId)?.has(stage) !== true,
    );
    const localeOf = await this.#dependencies.preferenceReader.getUserLocales(
      activeChecks.map((check) => UserId.reconstitute(check.userId)),
    );

    const notifications = activeChecks.map((check) =>
      toWinbackNotification(check, today, {
        translator: this.#dependencies.translator,
        locale: localeOf(check.userId),
      }),
    );

    if (notifications.length > 0) {
      await this.#dependencies.notificationPublisher.execute(notifications);
    }
    return notifications.length;
  }
}

interface WinbackCheck {
  readonly userId: string;
  readonly stage: WinbackStageName;
  readonly lastUsedAt: Temporal.Instant;
}

function toWinbackChecks(
  users: readonly WinbackUserReadModel[],
  today: Temporal.PlainDate,
): WinbackCheck[] {
  return users.flatMap((user) => {
    const { daysSinceLastUse } = recipientActivityStatusOf(user, today);
    const stage = resolveWinbackStage(daysSinceLastUse);
    return stage == null
      ? []
      : [{ userId: user.id, stage, lastUsedAt: user.lastActiveAt ?? user.createdAt }];
  });
}

function toWinbackNotification(
  check: WinbackCheck,
  today: Temporal.PlainDate,
  rendering: NotificationRendering,
): CreateNotificationData {
  const message = createWinbackNotificationMessage({
    stage: check.stage,
    ...rendering,
    variantContext: {
      campaignKey: `${SCHEDULER_CAMPAIGN_KEY.WINBACK}.${check.stage}`,
      recipientId: check.userId,
      occurrenceKey: today.toString(),
    },
  });
  return {
    userId: check.userId,
    type: "WINBACK",
    purpose: "ENGAGEMENT",
    campaignKey: SCHEDULER_CAMPAIGN_KEY.WINBACK,
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    notificationDate: today,
    metadata: { stage: check.stage },
  };
}
