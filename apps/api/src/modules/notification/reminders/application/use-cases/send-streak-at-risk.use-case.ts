import { isAllCompleted } from "@aido/api/vocabulary";

import { computeEffectiveStreak } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NotificationHistoryReaderPort,
  PublishNotificationBatchUseCase,
} from "../../../notifications/notification-notifications.public.js";
import { createStreakAtRiskNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import { resolveRecipientLocale } from "../../../shared/domain/recipient-locale.domain-service.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { type ReEngagementReaderPort } from "../ports/re-engagement-reader.port.js";
import { readRecipientPages } from "../ports/recipient-page.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { UserWithTodosAndStreakReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

/**
 * 스트릭 위기 Strategy (20:15)
 *
 * 스트릭 3일 이상인 유저 중 오늘 할일을 아직 다 완료하지 못한 유저에게
 * 스트릭 위기 알림을 발송합니다.
 * 고정 시간(20:15) 전용 — 야간(21:00) 시작 전 마지막 넛지.
 */
interface StreakAtRiskStrategyDependencies {
  readonly reader: Pick<ReEngagementReaderPort, "listStreakAtRiskUsers">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendStreakAtRiskUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: StreakAtRiskStrategyDependencies;

  constructor(dependencies: StreakAtRiskStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today, tomorrow } = timezoneContext;

    // 스트릭 3일+ 유저 중 오늘 미완료 할일이 있는 유저 조회
    let sent = 0;
    for await (const users of readRecipientPages(
      (page) =>
        this.#dependencies.reader.listStreakAtRiskUsers({ timezones, today, tomorrow }, page),
      ({ id }) => id,
    )) {
      sent += await this.#sendPage(users, today);
    }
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
    // StreakService로 isAtRisk 재검증 + streak >= 3 필터
    // effective streak 값을 보존하여 알림 메시지에 사용
    const atRiskUsers = users
      .map((user) => toAtRiskUser(user, today))
      .filter((u): u is NonNullable<typeof u> => u != null);

    if (atRiskUsers.length === 0) {
      return 0;
    }

    // 중복 방지
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: atRiskUsers.map((u) => UserId.reconstitute(u.id)),
        type: "STREAK_AT_RISK",
        notificationDate: today,
      });

    const filteredUsers = atRiskUsers.filter((u) => !alreadyNotified.has(u.id));

    if (filteredUsers.length === 0) {
      return 0;
    }

    const notifications = filteredUsers.map((user) => {
      const message = createStreakAtRiskNotificationMessage({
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

// identity의 스트릭 판정은 아직 UTC 자정 Date로 계산한다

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
