import { isAllCompleted } from "@aido/api/vocabulary";

import { computeEffectiveStreak } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createStreakAtRiskNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { resolveRecipientLocale } from "../../../shared/domain/recipient-locale.domain-service.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { EVENING_STREAK_COPY_KEY_PREFIX } from "../daily-reminder-notification.mapper.js";
import type { ReEngagementReaderPort } from "../ports/re-engagement.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { UserWithTodosAndStreakReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface StreakAtRiskStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<ReEngagementReaderPort, "listStreakAtRiskUsers">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds" | "listUserIdsNotifiedWithCopy"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/** 야간(21:00)이 시작되기 전 마지막 알림이라 20:15에 고정한다 */
export class SendStreakAtRiskUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: StreakAtRiskStrategyDependencies;

  constructor(dependencies: StreakAtRiskStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today, tomorrow } = timezoneContext;

    const sent = await sendRecipientPages(
      readRecipientPages(
        (page) =>
          this.#dependencies.reader.listStreakAtRiskUsers({ timezones, today, tomorrow }, page),
        ({ id }) => id,
      ),
      (users) => this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.STREAK_AT_RISK_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    users: readonly UserWithTodosAndStreakReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    // 저장된 연속 기록은 끊긴 뒤에도 남아 있어 오늘 기준으로 다시 계산해 거른다
    const atRiskUsers = users
      .map((user) => toAtRiskUser(user, today))
      .filter((u): u is NonNullable<typeof u> => u != null);

    if (atRiskUsers.length === 0) {
      return 0;
    }

    const userIds = atRiskUsers.map((u) => UserId.reconstitute(u.id));
    const { notificationHistoryReader } = this.#dependencies;
    const [alreadyNotified, toldInEvening] = await Promise.all([
      notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds,
        type: "STREAK_AT_RISK",
        notificationDate: today,
      }),
      // 오늘 저녁 알림이 이미 연속 기록을 말했으면 같은 부탁을 되풀이하지 않는다
      notificationHistoryReader.listUserIdsNotifiedWithCopy({
        userIds,
        types: ["EVENING_REMINDER"],
        copyKeyPrefixes: [EVENING_STREAK_COPY_KEY_PREFIX],
        since: today,
      }),
    ]);

    const filteredUsers = atRiskUsers.filter(
      ({ id }) => !alreadyNotified.has(id) && !toldInEvening.has(id),
    );

    if (filteredUsers.length === 0) {
      return 0;
    }

    const notifications = filteredUsers.map((user) => {
      const message = createStreakAtRiskNotificationMessage({
        translator: this.#dependencies.translator,
        streak: user.effectiveStreak,
        locale: user.locale,
        variantContext: {
          campaignKey: SCHEDULER_CAMPAIGN_KEY.STREAK_AT_RISK,
          recipientId: user.id,
          occurrenceKey: today.toString(),
        },
      });
      return {
        userId: user.id,
        type: "STREAK_AT_RISK" as const,
        purpose: "ENGAGEMENT" as const,
        campaignKey: SCHEDULER_CAMPAIGN_KEY.STREAK_AT_RISK,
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

function toAtRiskUser(user: UserWithTodosAndStreakReadModel, today: Temporal.PlainDate) {
  const total = user.todos.length;
  const completed = user.todos.filter((t) => t.completed).length;

  if (isAllCompleted(completed, total)) {
    return null;
  }

  const { streak, isAtRisk } = computeEffectiveStreak({
    currentStreak: user.preference?.currentStreak ?? 0,
    lastCompletedDate: user.preference?.lastCompletedDate ?? null,
    todosCompleted: completed,
    todosTotal: total,
    today,
  });

  return isAtRisk && streak >= 3
    ? {
        id: user.id,
        effectiveStreak: streak,
        locale: resolveRecipientLocale({
          storedLocale: user.preference?.locale ?? null,
          lastRequestLocale: null,
        }),
      }
    : null;
}
