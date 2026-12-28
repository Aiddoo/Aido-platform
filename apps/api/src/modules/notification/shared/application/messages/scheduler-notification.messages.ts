import { completionRate, weeklyAchievementBadge } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import {
  reminderLeadMinutes,
  invalidReminderStage,
  type SnoozedReminderTiming,
} from "../../domain/todo-reminder-stage.constants.js";
import type {
  LocalizedVariantInput,
  NotificationMessage,
} from "./notification-copy-catalog.messages.js";
import {
  SCHEDULER_COPY,
  SOCIAL_COPY,
  SYSTEM_COPY,
} from "./notification-copy-templates.messages.js";
import { renderNotificationTemplate, toNameFact } from "./notification-copy.messages.js";

export interface TodoReminderNotificationInput extends LocalizedVariantInput {
  readonly todoTitle: string;
  readonly stage: string;
}

export interface WeeklyAchievementNotificationInput extends LocalizedVariantInput {
  readonly completedCount: number;
  readonly totalCount: number;
  /** 지난주 기록으로 새 고양이 배지를 받았고 앱에 그 화면이 있는지 */
  readonly hasNewCatBadge: boolean;
}

export type SocialDigestNotificationInput = LocalizedVariantInput &
  (
    | { readonly kind: "single"; readonly friendName: string }
    | { readonly kind: "multiple"; readonly completedFriendCount: number }
  );

export interface StreakAtRiskNotificationInput extends LocalizedVariantInput {
  readonly streak: number;
}

export interface NudgeSuggestionNotificationInput extends LocalizedVariantInput {
  readonly friendName: string;
}

export function createTodoReminderNotificationMessage({
  todoTitle,
  stage,
  ...rendering
}: TodoReminderNotificationInput): NotificationMessage {
  if (stage !== "10min" && stage !== "60min") {
    const minutes = reminderLeadMinutes(stage);
    if (minutes == null) {
      throw invalidReminderStage();
    }
    return renderNotificationTemplate(SCHEDULER_COPY.TODO_REMINDER_CUSTOM, {
      ...rendering,
      facts: { todoTitle, minutes },
    });
  }
  return renderNotificationTemplate(
    stage === "10min" ? SCHEDULER_COPY.TODO_REMINDER_10MIN : SCHEDULER_COPY.TODO_REMINDER_60MIN,
    { ...rendering, facts: { todoTitle } },
  );
}

export interface TodoReminderSnoozedNotificationInput extends LocalizedVariantInput {
  readonly todoTitle: string;
  readonly timing: SnoozedReminderTiming;
}

export function createTodoReminderSnoozedNotificationMessage({
  todoTitle,
  timing,
  ...rendering
}: TodoReminderSnoozedNotificationInput): NotificationMessage {
  if (timing.kind === "minutes-left") {
    return createTodoReminderNotificationMessage({
      ...rendering,
      todoTitle,
      stage: timing.stage,
    });
  }
  return renderNotificationTemplate(
    timing.kind === "soon"
      ? SCHEDULER_COPY.TODO_REMINDER_SNOOZED_BEFORE_START
      : SCHEDULER_COPY.TODO_REMINDER_SNOOZED,
    { ...rendering, facts: { todoTitle } },
  );
}

export function createTodoSeriesPausedNotificationMessage(
  rendering: LocalizedVariantInput,
): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.TODO_SERIES_PAUSED, {
    ...rendering,
    facts: {},
    templateKey: "todo_series.paused",
  });
}

export function createWeeklyAchievementNotificationMessage({
  completedCount,
  totalCount,
  hasNewCatBadge,
  ...rendering
}: WeeklyAchievementNotificationInput): NotificationMessage {
  if (hasNewCatBadge) {
    return renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_NEW_BADGE, {
      ...rendering,
      facts: { completedCount },
      templateKey: "weekly_achievement.new_badge",
    });
  }
  return match(weeklyAchievementBadge(completedCount, totalCount))
    .with("perfect", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_PERFECT, {
        ...rendering,
        facts: { completedCount },
        templateKey: "weekly_achievement.perfect",
      }),
    )
    .with("almost", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_ALMOST, {
        ...rendering,
        facts: { rate: completionRate(completedCount, totalCount) },
        templateKey: "weekly_achievement.almost",
      }),
    )
    .with("completed", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT, {
        ...rendering,
        facts: { completedCount },
        templateKey: "weekly_achievement.standard",
      }),
    )
    .exhaustive();
}

export function createSocialDigestNotificationMessage(
  input: SocialDigestNotificationInput,
): NotificationMessage {
  const { locale, translator, variantContext } = input;
  if (input.kind === "single") {
    return renderNotificationTemplate(SOCIAL_COPY.SOCIAL_DIGEST_SINGLE, {
      facts: { friendName: toNameFact(input.friendName, locale) },
      locale,
      translator,
      variantContext,
      templateKey: "social_digest.single",
    });
  }
  return renderNotificationTemplate(SOCIAL_COPY.SOCIAL_DIGEST_MULTI, {
    facts: { completedFriendCount: input.completedFriendCount },
    locale,
    translator,
    variantContext,
    templateKey: "social_digest.multi",
  });
}

export function createLunchNudgeNotificationMessage(
  rendering: LocalizedVariantInput,
): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.LUNCH_NUDGE, {
    ...rendering,
    facts: {},
  });
}

export function createStreakAtRiskNotificationMessage({
  streak,
  ...rendering
}: StreakAtRiskNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.STREAK_AT_RISK, {
    ...rendering,
    facts: { streak },
  });
}

export function createNudgeSuggestionNotificationMessage({
  friendName,
  ...rendering
}: NudgeSuggestionNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.NUDGE_SUGGEST, {
    ...rendering,
    facts: { friendName: toNameFact(friendName, rendering.locale) },
  });
}
