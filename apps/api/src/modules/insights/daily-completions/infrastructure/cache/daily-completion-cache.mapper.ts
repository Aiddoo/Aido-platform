import { z } from "zod";

import type { DailyCompletionRangeReadModel } from "../../application/read-models/daily-completion-range.read-model.js";
import { DateRange } from "../../domain/date-range.vo.js";

const PLAIN_DATE_SCHEMA = z.iso.date().transform((value) => Temporal.PlainDate.from(value));

// 모양을 바꾸면 배포 중 이전 서버와 같은 키를 읽지 않도록 DailyCompletionCacheKey의 버전을 함께 올린다
export const DAILY_COMPLETION_RANGE_ROW_SCHEMA = z.object({
  completions: z.array(
    z.object({
      date: PLAIN_DATE_SCHEMA,
      totalTodos: z.number(),
      completedTodos: z.number(),
      isComplete: z.boolean(),
      completionRate: z.number(),
      categoryColors: z.array(z.string()),
      categoryBreakdown: z.array(
        z.object({
          categoryId: z.number(),
          color: z.string(),
          totalTodos: z.number(),
          completedTodos: z.number(),
        }),
      ),
    }),
  ),
  totalCompleteDays: z.number(),
  dateRange: z.object({ startDate: PLAIN_DATE_SCHEMA, endDate: PLAIN_DATE_SCHEMA }),
});

type DailyCompletionRangeRow = z.infer<typeof DAILY_COMPLETION_RANGE_ROW_SCHEMA>;
type DailyCompletionRangeInsertRow = z.input<typeof DAILY_COMPLETION_RANGE_ROW_SCHEMA>;

export function toDailyCompletionRange(
  row: DailyCompletionRangeRow,
): DailyCompletionRangeReadModel {
  return {
    range: DateRange.create(row.dateRange.startDate, row.dateRange.endDate),
    completions: row.completions,
    totalCompleteDays: row.totalCompleteDays,
  };
}

export function toDailyCompletionRangeRow(
  value: DailyCompletionRangeReadModel,
): DailyCompletionRangeInsertRow {
  return {
    completions: value.completions.map((completion) => ({
      date: completion.date.toString(),
      totalTodos: completion.totalTodos,
      completedTodos: completion.completedTodos,
      isComplete: completion.isComplete,
      completionRate: completion.completionRate,
      categoryColors: [...completion.categoryColors],
      categoryBreakdown: [...completion.categoryBreakdown],
    })),
    totalCompleteDays: value.totalCompleteDays,
    dateRange: { startDate: value.range.start.toString(), endDate: value.range.end.toString() },
  };
}
