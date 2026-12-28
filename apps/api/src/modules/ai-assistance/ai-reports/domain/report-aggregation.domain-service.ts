import { completionRate, DAYS_OF_WEEK, isAllCompleted } from "@aido/api/vocabulary";
import { groupBy, keyBy, orderBy, range, sumBy } from "es-toolkit";

import { instantFromDate } from "#api/shared/domain/time/instant";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { dayOfWeekOf } from "../../shared/domain/user-calendar.domain-service.js";
import type {
  ActivityPeriod,
  AggregationInputs,
  CategoryTodoGroup,
  DailyCompletionItem,
  DayPatternItem,
  ReportAggregation,
  ReportCategory,
  StoredCategoryBreakdownItem,
  TimePatternItem,
} from "./ai-reports.constants.js";

export const FALLBACK_CATEGORY_COLOR = "#808080";

export function computeCategoryBreakdown(
  groups: readonly CategoryTodoGroup[],
  categories: readonly ReportCategory[],
  fallbackCategoryName: string,
): StoredCategoryBreakdownItem[] {
  const categoryById = keyBy(categories, (category) => category.id);
  const breakdown = groups.map(({ categoryId, total, completed }) => {
    const category = categoryById[categoryId];
    return {
      name: category?.name ?? fallbackCategoryName,
      color: category?.color ?? FALLBACK_CATEGORY_COLOR,
      icon: category?.icon ?? null,
      total,
      completed,
      rate: completionRate(completed, total),
    };
  });

  return orderBy(breakdown, ["total"], ["desc"]);
}

export function computeDayPatterns(dailyCounts: readonly DailyCompletionItem[]): DayPatternItem[] {
  const byWeekday = groupBy(dailyCounts, ({ date }) => dayOfWeekOf(date));
  return DAYS_OF_WEEK.map((day) => {
    const days = byWeekday[day] ?? [];
    const total = sumBy(days, (item) => item.total);
    const completed = sumBy(days, (item) => item.completed);
    return { day, total, completed, rate: completionRate(completed, total) };
  });
}

// 동률이면 이른 시간을 먼저 고른다. 저장된 옛 리포트도 같은 순서로 읽는다.
export function orderTimePatterns(patterns: readonly TimePatternItem[]): TimePatternItem[] {
  return orderBy(patterns, ["count", "hour"], ["desc", "asc"]);
}

export function findPeakHour(patterns: readonly TimePatternItem[]): number | null {
  const [peak] = orderTimePatterns(patterns.filter(({ count }) => count > 0));
  return peak?.hour ?? null;
}

// 날짜별 기록이 없는 1.16.0 전 리포트에서는 완벽한 날 수를 알 수 없다.
export function countPerfectDays(
  dailyCompletions: readonly DailyCompletionItem[] | null,
): number | null {
  return (
    dailyCompletions?.filter(({ completed, total }) => isAllCompleted(completed, total)).length ??
    null
  );
}

export function computeDailyCompletions(
  dailyCounts: readonly DailyCompletionItem[],
  period: { readonly firstDay: Temporal.PlainDate; readonly lastDay: Temporal.PlainDate },
): DailyCompletionItem[] {
  const byDate = keyBy(dailyCounts, ({ date }) => date.toString());
  const dayCount = period.firstDay.until(period.lastDay, { largestUnit: "days" }).days + 1;
  return range(dayCount).map((offset) => {
    const date = period.firstDay.add({ days: offset });
    return byDate[date.toString()] ?? { date, total: 0, completed: 0 };
  });
}

// 빈 날은 연속 달성을 끊지 않는다. 날짜를 채운 리포트에서 마지막 미완료 날까지만 센다.
export function computeStreakDays(days: readonly DailyCompletionItem[]): number {
  let streak = 0;
  for (let index = days.length - 1; index >= 0; index--) {
    const day = days[index];
    if (day == null || day.total === 0) {
      continue;
    }
    if (!isAllCompleted(day.completed, day.total)) {
      break;
    }
    streak++;
  }
  return streak;
}

export function assembleAggregatedData(
  inputs: AggregationInputs,
  period: Pick<ActivityPeriod, "startDate" | "endDate" | "timezone">,
  fallbackCategoryName: string,
): ReportAggregation {
  const {
    dailyCounts,
    previousTotal,
    previousCompleted,
    categoryCounts,
    categories,
    completionHours,
  } = inputs;
  const totalTodos = sumBy(dailyCounts, (day) => day.total);
  const completedTodos = sumBy(dailyCounts, (day) => day.completed);
  const dailyCompletions = computeDailyCompletions(dailyCounts, {
    firstDay: localDateIn(instantFromDate(period.startDate), period.timezone),
    lastDay: localDateIn(instantFromDate(period.endDate), period.timezone).subtract({ days: 1 }),
  });

  return {
    totalTodos,
    completedTodos,
    completionRate: completionRate(completedTodos, totalTodos),
    prevCompletionRate: previousTotal > 0 ? completionRate(previousCompleted, previousTotal) : null,
    streakDays: computeStreakDays(dailyCompletions),
    categoryBreakdown: computeCategoryBreakdown(categoryCounts, categories, fallbackCategoryName),
    dayPatterns: computeDayPatterns(dailyCounts),
    timePatterns: orderTimePatterns(completionHours),
    dailyCompletions,
    hasActivity: totalTodos > 0,
  };
}
