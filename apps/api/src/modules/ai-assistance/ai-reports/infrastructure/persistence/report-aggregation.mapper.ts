import { sumBy } from "es-toolkit";

import type { AggregationInputs, ReportCategory } from "../../domain/ai-reports.constants.js";

interface CountGroup {
  readonly completed: boolean;
  readonly count: number;
}

interface DailyCountGroup extends CountGroup {
  readonly startDate: Temporal.PlainDate;
  readonly hour: number | null;
}

interface CategoryCountGroup extends CountGroup {
  readonly categoryId: number;
}

function groupCounts<T extends CountGroup, K>(rows: readonly T[], keyOf: (row: T) => K) {
  const groups = new Map<K, { total: number; completed: number }>();
  for (const row of rows) {
    const key = keyOf(row);
    const counts = groups.get(key) ?? { total: 0, completed: 0 };
    counts.total += row.count;
    if (row.completed) {
      counts.completed += row.count;
    }
    groups.set(key, counts);
  }
  return groups;
}

export function toAggregationInputs({
  daily,
  previous,
  byCategory,
  categories,
}: {
  readonly daily: readonly DailyCountGroup[];
  readonly previous: readonly CountGroup[];
  readonly byCategory: readonly CategoryCountGroup[];
  readonly categories: readonly ReportCategory[];
}): AggregationInputs {
  const dates = groupCounts(daily, ({ startDate }) => startDate.toString());
  const categoryTotals = groupCounts(byCategory, ({ categoryId }) => categoryId);
  const hours = new Map<number, number>();
  for (const { hour, count } of daily) {
    if (hour != null) {
      hours.set(hour, (hours.get(hour) ?? 0) + count);
    }
  }

  return {
    dailyCounts: Array.from(dates, ([date, counts]) => ({
      date: Temporal.PlainDate.from(date),
      ...counts,
    })),
    previousTotal: sumBy(previous, (row) => row.count),
    previousCompleted: previous.find((row) => row.completed)?.count ?? 0,
    categoryCounts: Array.from(categoryTotals, ([categoryId, counts]) => ({
      categoryId,
      ...counts,
    })),
    categories,
    completionHours: Array.from(hours, ([hour, count]) => ({ hour, count })),
  };
}
