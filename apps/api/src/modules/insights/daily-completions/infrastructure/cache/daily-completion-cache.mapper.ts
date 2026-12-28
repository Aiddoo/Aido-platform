import {
  dailyCompletionsRangeResponseSchema,
  dailyCompletionSummarySchema,
} from "@aido/api/contracts/daily-completion/v1";
import { z } from "zod";

import type { DailyCompletionRangeReadModel } from "../../application/read-models/daily-completion-range.read-model.js";
import type { DateRange } from "../../domain/date-range.vo.js";

const PLAIN_DATE_SCHEMA = z.iso.date().transform((value) => Temporal.PlainDate.from(value));

// 모양을 바꾸면 배포 중 이전 서버와 같은 키를 읽지 않도록 DailyCompletionCacheKey의 버전을 함께 올린다
export const DAILY_COMPLETION_RANGE_ROW_SCHEMA = dailyCompletionsRangeResponseSchema
  .omit({ multiDayTodos: true })
  .extend({
    completions: z.array(
      dailyCompletionSummarySchema
        .extend({ date: PLAIN_DATE_SCHEMA })
        .refine(
          ({ completedTodos, totalTodos, categoryBreakdown }) =>
            completedTodos <= totalTodos &&
            categoryBreakdown.every((category) => category.completedTodos <= category.totalTodos),
        ),
    ),
    dateRange: z.object({ startDate: PLAIN_DATE_SCHEMA, endDate: PLAIN_DATE_SCHEMA }),
  })
  .refine(({ completions, totalCompleteDays }) => totalCompleteDays <= completions.length);

type DailyCompletionRangeRow = z.infer<typeof DAILY_COMPLETION_RANGE_ROW_SCHEMA>;

export function toDailyCompletionRange(
  row: DailyCompletionRangeRow,
  range: DateRange,
): DailyCompletionRangeReadModel | null {
  if (!row.dateRange.startDate.equals(range.start) || !row.dateRange.endDate.equals(range.end)) {
    return null;
  }
  return {
    range,
    completions: row.completions,
    totalCompleteDays: row.totalCompleteDays,
  };
}
