import { completionRate, isAllCompleted } from '@aido/api/vocabulary';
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
import { completionRateSchema } from '@src/shared/domains/completion-rate.model';
import { compact, groupBy, keyBy, orderBy, range, uniqBy } from 'es-toolkit';
import { z } from 'zod';

import type { TodoDeletion } from './todo-deletion.model';
import { type Todo, TodoPolicy } from './todo.model';

export const categoryCompletionSchema = z.object({
  categoryId: z.int(),
  color: z.string(),
  totalTodos: z.int().min(0),
  completedTodos: z.int().min(0),
});
export type CategoryCompletion = z.infer<typeof categoryCompletionSchema>;

export const dailyCompletionSummarySchema = z.object({
  date: dateKeySchema,
  totalTodos: z.int().min(0),
  completedTodos: z.int().min(0),
  isComplete: z.boolean(),
  completionRate: completionRateSchema,
  /** 그날 할 일이 있는 카테고리마다 센 수. 서버도 앱도 categoryId 오름차순이라 같은 날을 다시 받아도 같은 값이다 */
  categoryBreakdown: z.array(categoryCompletionSchema),
});
export type DailyCompletionSummary = z.infer<typeof dailyCompletionSummarySchema>;

/** untouched 하나도 끝내지 않음, partial 섞임, complete 모두 끝냄 */
export type CompletionStatus = 'untouched' | 'partial' | 'complete';

/** 날짜 key로 찾는 완료 기록. 할 일이 없는 날은 없다 */
export type CompletionsByDate = Record<string, DailyCompletionSummary>;

export const dailyCompletionsResultSchema = z.object({
  completions: z.array(dailyCompletionSummarySchema),
  totalCompleteDays: z.int().min(0),
  dateRange: z.object({ startDate: dateKeySchema, endDate: dateKeySchema }),
});
export type DailyCompletionsResult = z.infer<typeof dailyCompletionsResultSchema>;

export interface DailyCompletionRange {
  startDate: DateKey;
  endDate: DateKey;
}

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

/** 서버처럼 categoryId 오름차순이다 */
function countTodosByCategory(todos: readonly Todo[]): CategoryCompletion[] {
  const todosByCategory = groupBy(todos, (todo) => todo.category.id);
  const categories = uniqBy(
    todos.map((todo) => todo.category),
    (category) => category.id,
  );
  const counts = categories.map(({ id, color }) => {
    const categoryTodos = todosByCategory[id] ?? [];
    return {
      categoryId: id,
      color,
      totalTodos: categoryTodos.length,
      completedTodos: categoryTodos.filter((todo) => todo.completed).length,
    };
  });

  return orderBy(counts, [(count) => count.categoryId], ['asc']);
}

/** 지운 할 일을 그 카테고리에서 뺀다. 하나도 남지 않은 카테고리는 서버 응답처럼 목록에서 빠진다 */
function subtractRemovedTodos(
  categories: readonly CategoryCompletion[],
  removedTodos: readonly Todo[],
): CategoryCompletion[] {
  const removedCounts = keyBy(countTodosByCategory(removedTodos), (count) => count.categoryId);

  return categories.flatMap((category) => {
    const removed = removedCounts[category.categoryId];
    if (removed == null) {
      return [category];
    }
    const totalTodos = category.totalTodos - removed.totalTodos;
    if (totalTodos <= 0) {
      return [];
    }
    return [
      {
        ...category,
        totalTodos,
        completedTodos: Math.max(category.completedTodos - removed.completedTodos, 0),
      },
    ];
  });
}

function createDailyCompletionSummary(
  summary: Pick<
    DailyCompletionSummary,
    'date' | 'totalTodos' | 'completedTodos' | 'categoryBreakdown'
  >,
): DailyCompletionSummary {
  const { totalTodos, completedTodos } = summary;
  return {
    ...summary,
    isComplete: isAllCompleted(completedTodos, totalTodos),
    completionRate: completionRate(completedTodos, totalTodos),
  };
}

function createDayCompletion(date: DateKey, dayTodos: readonly Todo[]): DailyCompletionSummary {
  return createDailyCompletionSummary({
    date,
    totalTodos: dayTodos.length,
    completedTodos: dayTodos.filter((todo) => todo.completed).length,
    categoryBreakdown: countTodosByCategory(dayTodos),
  });
}

/** 하루의 기록에서 지운 할 일을 뺀다. 하나도 남지 않으면 그날의 기록이 없어 null이다 */
function subtractRemovedTodosFromDay(
  completion: DailyCompletionSummary,
  removedTodos: readonly Todo[],
): DailyCompletionSummary | null {
  const totalTodos = completion.totalTodos - removedTodos.length;
  if (totalTodos <= 0) {
    return null;
  }
  const removedCompletedCount = removedTodos.filter((todo) => todo.completed).length;
  return createDailyCompletionSummary({
    date: completion.date,
    totalTodos,
    completedTodos: Math.max(completion.completedTodos - removedCompletedCount, 0),
    categoryBreakdown: subtractRemovedTodos(completion.categoryBreakdown, removedTodos),
  });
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

export const DailyCompletionPolicy = {
  getStatus(completion: DailyCompletionSummary): CompletionStatus {
    if (completion.isComplete) {
      return 'complete';
    }
    return completion.completedTodos === 0 ? 'untouched' : 'partial';
  },

  getRemainingCount(completion: DailyCompletionSummary): number {
    return completion.totalTodos - completion.completedTodos;
  },

  // 할 일이 없는 카테고리는 없음이다
  findCategory(completion: DailyCompletionSummary, categoryId: number): CategoryCompletion | null {
    return (
      completion.categoryBreakdown.find((category) => category.categoryId === categoryId) ?? null
    );
  },

  /** 할 일이 많은 순서이고, 같으면 categoryId 순서다 */
  getCategoriesByTodoCount(completion: DailyCompletionSummary): CategoryCompletion[] {
    return orderBy(
      completion.categoryBreakdown,
      [(category) => category.totalTodos, (category) => category.categoryId],
      ['desc', 'asc'],
    );
  },

  /** 그날을 대표하는 카테고리. 할 일이 없는 날은 없음이다 */
  findLargestCategory(completion: DailyCompletionSummary): CategoryCompletion | null {
    const [largest] = this.getCategoriesByTodoCount(completion);
    return largest ?? null;
  },

  withTodoDailyCompletion(
    result: DailyCompletionsResult,
    date: DateKey,
    todos: readonly Todo[],
  ): DailyCompletionsResult {
    const { startDate, endDate } = result.dateRange;
    const isInRange = startDate <= date && date <= endDate;
    if (!isInRange) {
      return result;
    }
    const dayTodos = todos.filter((todo) => TodoPolicy.isTodoOnDate(todo, date));
    const others = result.completions.filter((completion) => completion.date !== date);
    return withCompletions(
      result,
      dayTodos.length === 0 ? others : [...others, createDayCompletion(date, dayTodos)],
    );
  },

  withoutDeletedTodos(
    result: DailyCompletionsResult,
    deletions: readonly TodoDeletion[],
  ): DailyCompletionsResult {
    const removedTodos = deletions.flatMap((deletion) => deletion.removedTodos);
    const completions = result.completions.map((completion) =>
      subtractRemovedTodosFromDay(
        completion,
        removedTodos.filter((todo) => TodoPolicy.isTodoOnDate(todo, completion.date)),
      ),
    );
    return withCompletions(result, compact(completions));
  },
};
