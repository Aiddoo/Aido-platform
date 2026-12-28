import type { TimeFormat } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type {
  NotificationCopyFacts,
  NotificationMessage,
  NotificationRendering,
  NotificationVariantContext,
} from "../../shared/application/messages/notification-copy-catalog.messages.js";
import { SCHEDULER_COPY } from "../../shared/application/messages/notification-copy-templates.messages.js";
import {
  type NotificationCopyTemplate,
  renderNotificationTemplate,
} from "../../shared/application/messages/notification-copy.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../shared/domain/notification-campaign.constants.js";
import type { CreateNotificationData } from "../../shared/domain/notification-draft.constants.js";
import { resolveRecipientLocale } from "../../shared/domain/recipient-locale.domain-service.js";
import type {
  EveningReminderBriefing,
  MorningReminderBriefing,
} from "../domain/daily-reminder.domain-service.js";

/** 저녁 알림에 연속 기록을 담은 문구들의 키 앞부분. 이 문구를 받은 날에는 연속 위기 알림을 보내지 않는다 */
export const EVENING_STREAK_COPY_KEY_PREFIX = SCHEDULER_COPY.EVENING_STREAK.key;

interface DailyReminderRecipient {
  readonly id: string;
  readonly preference: { readonly locale: string; readonly timeFormat: TimeFormat };
}

interface DailyReminderOptions {
  readonly today: Temporal.PlainDate;
  readonly translator: NotificationRendering["translator"];
}

interface DailyReminderRendering extends NotificationRendering {
  readonly timeFormat: TimeFormat;
  readonly variantContext: NotificationVariantContext;
}

export function toMorningReminderNotification(
  user: DailyReminderRecipient,
  briefing: MorningReminderBriefing,
  options: DailyReminderOptions,
): CreateNotificationData {
  return toDailyReminderNotification(user, options, {
    type: "MORNING_REMINDER",
    createMessage: (rendering) => morningReminderMessageOf(briefing, rendering),
  });
}

export function toEveningReminderNotification(
  user: DailyReminderRecipient,
  briefing: EveningReminderBriefing,
  options: DailyReminderOptions,
): CreateNotificationData {
  return toDailyReminderNotification(user, options, {
    type: "EVENING_REMINDER",
    createMessage: (rendering) => eveningReminderMessageOf(briefing, rendering),
  });
}

function toDailyReminderNotification(
  user: DailyReminderRecipient,
  { today, translator }: DailyReminderOptions,
  {
    type,
    createMessage,
  }: {
    readonly type: "MORNING_REMINDER" | "EVENING_REMINDER";
    readonly createMessage: (rendering: DailyReminderRendering) => NotificationMessage;
  },
): CreateNotificationData {
  const campaignKey = SCHEDULER_CAMPAIGN_KEY[type];
  const message = createMessage({
    translator,
    locale: resolveRecipientLocale({
      storedLocale: user.preference.locale,
      lastRequestLocale: null,
    }),
    timeFormat: user.preference.timeFormat,
    variantContext: { campaignKey, recipientId: user.id, occurrenceKey: today.toString() },
  });
  return {
    userId: user.id,
    type,
    purpose: "SCHEDULED_SERVICE",
    campaignKey,
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    notificationDate: today,
  };
}

type DailyCopyRenderer = <TFacts extends NotificationCopyFacts>(
  template: NotificationCopyTemplate<TFacts>,
  templateKey: string,
  facts: TFacts,
) => NotificationMessage;

function dailyCopyRendererOf(
  options: Omit<DailyReminderRendering, "timeFormat">,
): DailyCopyRenderer {
  return (template, templateKey, facts) =>
    renderNotificationTemplate(template, { ...options, facts, templateKey });
}

export function morningReminderMessageOf(
  briefing: MorningReminderBriefing,
  { timeFormat, ...options }: DailyReminderRendering,
): NotificationMessage {
  const render = dailyCopyRendererOf(options);
  return match(briefing)
    .with({ kind: "pausing" }, () => render(SCHEDULER_COPY.MORNING_PAUSED, "morning.pausing", {}))
    .with({ kind: "timed" }, ({ count, todo }) =>
      render(SCHEDULER_COPY.MORNING_TODO_TIMED, "morning.timed", {
        count,
        todoTitle: todo.title,
        localTime: todo.localTime,
        timeFormat,
      }),
    )
    .with({ kind: "untimed" }, ({ count, todoTitle }) =>
      render(SCHEDULER_COPY.MORNING_TODO_UNTIMED, "morning.untimed", { count, todoTitle }),
    )
    .with({ kind: "single" }, ({ todoTitle, localTime }) =>
      render(SCHEDULER_COPY.MORNING_TODO_SINGLE, "morning.single", {
        todoTitle,
        localTime,
        timeFormat,
      }),
    )
    .with({ kind: "leftover" }, ({ count }) =>
      render(SCHEDULER_COPY.MORNING_LEFTOVER, "morning.leftover", { count }),
    )
    .with({ kind: "empty" }, () => render(SCHEDULER_COPY.MORNING_NO_TODO, "morning.no_todo", {}))
    .exhaustive();
}

export function eveningReminderMessageOf(
  briefing: EveningReminderBriefing,
  { timeFormat, ...options }: DailyReminderRendering,
): NotificationMessage {
  const render = dailyCopyRendererOf(options);
  return match(briefing)
    .with({ kind: "streakWeek" }, () =>
      render(SCHEDULER_COPY.EVENING_STREAK_7, "evening.streak_7", {}),
    )
    .with({ kind: "streakTwoWeeks" }, () =>
      render(SCHEDULER_COPY.EVENING_STREAK_14, "evening.streak_14", {}),
    )
    .with({ kind: "streakMonth" }, ({ streak }) =>
      render(SCHEDULER_COPY.EVENING_STREAK_30, "evening.streak_30", { streak }),
    )
    .with({ kind: "streak" }, ({ streak }) =>
      render(SCHEDULER_COPY.EVENING_STREAK, "evening.streak", { streak }),
    )
    .with({ kind: "tomorrowTimed" }, ({ todo }) =>
      render(SCHEDULER_COPY.EVENING_TOMORROW_TIMED, "evening.tomorrow_timed", {
        todoTitle: todo.title,
        localTime: todo.localTime,
        timeFormat,
      }),
    )
    .with({ kind: "tomorrowTodos" }, ({ count }) =>
      render(SCHEDULER_COPY.EVENING_TOMORROW_TODOS, "evening.tomorrow_todos", { count }),
    )
    // "오늘 1개를 모두 끝냈어요"가 어색해 하나만 끝낸 날은 개수를 말하지 않는다
    .with({ kind: "tomorrowEmpty", completedCount: 1 }, () =>
      render(SCHEDULER_COPY.EVENING_TOMORROW_EMPTY_SINGLE, "evening.tomorrow_empty_single", {}),
    )
    .with({ kind: "tomorrowEmpty" }, ({ completedCount }) =>
      render(SCHEDULER_COPY.EVENING_TOMORROW_EMPTY, "evening.tomorrow_empty", {
        count: completedCount,
      }),
    )
    .with({ kind: "streakAtRiskPartial" }, ({ streak, remaining }) =>
      render(SCHEDULER_COPY.EVENING_STREAK_RISK_PARTIAL, "evening.streak_risk_partial", {
        streak,
        remaining,
      }),
    )
    .with({ kind: "streakAtRiskNone" }, ({ streak }) =>
      render(SCHEDULER_COPY.EVENING_STREAK_RISK_NONE, "evening.streak_risk_none", { streak }),
    )
    .with({ kind: "oneLeft" }, ({ todoTitle }) =>
      render(SCHEDULER_COPY.EVENING_ONE_LEFT, "evening.one_left", { todoTitle }),
    )
    .with({ kind: "partial" }, ({ completedCount, remaining }) =>
      render(SCHEDULER_COPY.EVENING_PARTIAL, "evening.partial", {
        completed: completedCount,
        remaining,
      }),
    )
    .with({ kind: "none" }, ({ remaining }) =>
      render(SCHEDULER_COPY.EVENING_NONE, "evening.none", { count: remaining }),
    )
    .exhaustive();
}
