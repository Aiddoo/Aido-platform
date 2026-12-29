import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addMonthsToDateKey,
  dateKeySchema,
  diffDateKeysInMonths,
  getCalendarWeek,
  getMonthEndDateKey,
  getMonthStartDateKey,
  getYearStartDateKey,
  type DateKey,
} from '@src/shared/date/date-key';
import { compact, orderBy, range } from 'es-toolkit';
import { z } from 'zod';

import {
  findDailyCompletionForDate,
  DailyCompletionPolicy,
  type DailyCompletionSummary,
  dailyCompletionSummarySchema,
} from './daily-completion.model';
import type { TodoDeletion } from './todo-deletion.model';
import type { Todo } from './todo.model';

/** 날짜 key로 찾는 완료 기록. 할 일이 없는 날은 없다 */
export type CompletionsByDate = Record<string, DailyCompletionSummary>;

export const dailyCompletionsResultSchema = z.object({
  completions: z.array(dailyCompletionSummarySchema),
  totalCompleteDays: z.int().min(0),
  dateRange: z.object({ startDate: dateKeySchema, endDate: dateKeySchema }),
});
export type DailyCompletionsResult = z.infer<typeof dailyCompletionsResultSchema>;

export type DailyCompletionRange = DailyCompletionsResult['dateRange'];

/** 한 달(그 달 1일)의 완료 기록으로 받는 범위: 그 달을 일요일 시작 주로 채운 달력 칸 전체 */
export function getCompletionMonthRange(month: DateKey): DailyCompletionRange {
  return {
    startDate: getCalendarWeek(getMonthStartDateKey(month)).startDateKey,
    endDate: getCalendarWeek(getMonthEndDateKey(month)).endDateKey,
  };
}

/** 한 해(그 해 1월 1일)의 완료 기록으로 받는 범위. 달과 달리 앞뒤 주를 채우지 않는다 */
export function getCompletionYearRange(year: DateKey): DailyCompletionRange {
  const startDate = getYearStartDateKey(year);

  return {
    startDate,
    endDate: getMonthEndDateKey(addMonthsToDateKey(startDate, MONTHS_PER_YEAR - 1)),
  };
}

function isRangeWithin(range: DailyCompletionRange, outer: DailyCompletionRange): boolean {
  return outer.startDate <= range.startDate && range.endDate <= outer.endDate;
}

/** 그 기간을 덮는 가장 적은 달들(각 달 1일). 한 달 칸이 덮으면 그 달 하나, 아니면 걸친 달 모두다 */
export function getCompletionMonthsCovering(
  dateRange: DailyCompletionRange,
): [DateKey, ...DateKey[]] {
  const firstMonth = getMonthStartDateKey(dateRange.startDate);
  const laterMonthCount = diffDateKeysInMonths(firstMonth, dateRange.endDate);
  const months: [DateKey, ...DateKey[]] = [
    firstMonth,
    ...range(1, laterMonthCount + 1).map((offset) => addMonthsToDateKey(firstMonth, offset)),
  ];
  const coveringMonth = months.find((month) =>
    isRangeWithin(dateRange, getCompletionMonthRange(month)),
  );
  return coveringMonth == null ? months : [coveringMonth];
}

function withCompletions(
  result: DailyCompletionsResult,
  completions: readonly DailyCompletionSummary[],
): DailyCompletionsResult {
  const sorted = orderBy(completions, [(completion) => completion.date], ['asc']);
  return {
    ...result,
    completions: sorted,
    totalCompleteDays: sorted.filter((completion) => completion.isComplete).length,
  };
}

export const DailyCompletionsPolicy = {
  withTodosOnDate(
    result: DailyCompletionsResult,
    date: DateKey,
    todos: readonly Todo[],
  ): DailyCompletionsResult {
    const { startDate, endDate } = result.dateRange;
    const isInRange = startDate <= date && date <= endDate;
    if (!isInRange) {
      return result;
    }
    const day = findDailyCompletionForDate(date, todos);
    const others = result.completions.filter((completion) => completion.date !== date);
    return withCompletions(result, day == null ? others : [...others, day]);
  },

  withoutDeletedTodos(
    result: DailyCompletionsResult,
    deletions: readonly TodoDeletion[],
  ): DailyCompletionsResult {
    const removedTodos = deletions.flatMap((deletion) => deletion.removedTodos);
    const completions = result.completions.map((completion) =>
      DailyCompletionPolicy.withoutTodos(completion, removedTodos),
    );
    if (completions.every((completion, index) => completion === result.completions[index])) {
      return result;
    }
    return withCompletions(result, compact(completions));
  },
};
