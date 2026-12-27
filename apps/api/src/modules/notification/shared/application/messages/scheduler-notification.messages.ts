import { completionRate, type SupportedLocale, weeklyAchievementBadge } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import {
  reminderLeadMinutes,
  invalidReminderStage,
  type SnoozedReminderTiming,
} from "../../domain/todo-reminder-stage.constants.js";
import type {
  NotificationMessage,
  NotificationVariantContext,
} from "./notification-copy-catalog.messages.js";
import {
  SCHEDULER_COPY,
  SOCIAL_COPY,
  SYSTEM_COPY,
} from "./notification-copy-templates.messages.js";
import { renderNotificationTemplate, toNameFact } from "./notification-copy.messages.js";

interface LocalizedVariantInput {
  readonly locale: SupportedLocale;
  readonly variantContext?: NotificationVariantContext;
}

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
  locale,
  variantContext,
}: TodoReminderNotificationInput): NotificationMessage {
  if (stage !== "10min" && stage !== "60min") {
    const minutes = reminderLeadMinutes(stage);
    if (minutes == null) {
      throw invalidReminderStage();
    }
    return renderNotificationTemplate(SCHEDULER_COPY.TODO_REMINDER_CUSTOM, {
      facts: { todoTitle, minutes },
      locale,
      variantContext,
    });
  }
  return renderNotificationTemplate(
    stage === "10min" ? SCHEDULER_COPY.TODO_REMINDER_10MIN : SCHEDULER_COPY.TODO_REMINDER_60MIN,
    { facts: { todoTitle }, locale, variantContext },
  );
}

export interface TodoReminderSnoozedNotificationInput extends LocalizedVariantInput {
  readonly todoTitle: string;
  readonly timing: SnoozedReminderTiming;
}

export function createTodoReminderSnoozedNotificationMessage({
  todoTitle,
  timing,
  locale,
  variantContext,
}: TodoReminderSnoozedNotificationInput): NotificationMessage {
  if (timing.kind === "minutes-left") {
    return createTodoReminderNotificationMessage({
      todoTitle,
      stage: timing.stage,
      locale,
      variantContext,
    });
  }
  return renderNotificationTemplate(
    timing.kind === "soon"
      ? SCHEDULER_COPY.TODO_REMINDER_SNOOZED_BEFORE_START
      : SCHEDULER_COPY.TODO_REMINDER_SNOOZED,
    { facts: { todoTitle }, locale, variantContext },
  );
}

export function createTodoSeriesPausedNotificationMessage({
  locale,
  variantContext,
}: LocalizedVariantInput): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.TODO_SERIES_PAUSED, {
    facts: {},
    locale,
    variantContext,
    templateKey: "todo_series.paused",
  });
}

export function createWeeklyAchievementNotificationMessage({
  completedCount,
  totalCount,
  hasNewCatBadge,
  locale,
  variantContext,
}: WeeklyAchievementNotificationInput): NotificationMessage {
  if (hasNewCatBadge) {
    return renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_NEW_BADGE, {
      facts: { completedCount },
      locale,
      variantContext,
      templateKey: "weekly_achievement.new_badge",
    });
  }
  return match(weeklyAchievementBadge(completedCount, totalCount))
    .with("perfect", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_PERFECT, {
        facts: { completedCount },
        locale,
        variantContext,
        templateKey: "weekly_achievement.perfect",
      }),
    )
    .with("almost", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT_ALMOST, {
        facts: { rate: completionRate(completedCount, totalCount) },
        locale,
        variantContext,
        templateKey: "weekly_achievement.almost",
      }),
    )
    .with("completed", () =>
      renderNotificationTemplate(SYSTEM_COPY.WEEKLY_ACHIEVEMENT, {
        facts: { completedCount },
        locale,
        variantContext,
        templateKey: "weekly_achievement.standard",
      }),
    )
    .exhaustive();
}

export function createSocialDigestNotificationMessage(
  input: SocialDigestNotificationInput,
): NotificationMessage {
  const { locale } = input;
  if (input.kind === "single") {
    return renderNotificationTemplate(SOCIAL_COPY.SOCIAL_DIGEST_SINGLE, {
      facts: { friendName: toNameFact(input.friendName, locale) },
      locale,
      variantContext: input.variantContext,
      templateKey: "social_digest.single",
    });
  }
  return renderNotificationTemplate(SOCIAL_COPY.SOCIAL_DIGEST_MULTI, {
    facts: { completedFriendCount: input.completedFriendCount },
    locale,
    variantContext: input.variantContext,
    templateKey: "social_digest.multi",
  });
}

export function createLunchNudgeNotificationMessage({
  locale,
  variantContext,
}: LocalizedVariantInput): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.LUNCH_NUDGE, {
    facts: {},
    locale,
    variantContext,
  });
}

export function createStreakAtRiskNotificationMessage({
  streak,
  locale,
  variantContext,
}: StreakAtRiskNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SCHEDULER_COPY.STREAK_AT_RISK, {
    facts: { streak },
    locale,
    variantContext,
  });
}

export function createNudgeSuggestionNotificationMessage({
  friendName,
  locale,
  variantContext,
}: NudgeSuggestionNotificationInput): NotificationMessage {
  return renderNotificationTemplate(SOCIAL_COPY.NUDGE_SUGGEST, {
    facts: { friendName: toNameFact(friendName, locale) },
    locale,
    variantContext,
  });
}
