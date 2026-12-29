import { completionRate, isAllCompleted } from '@aido/api/vocabulary';
import { type DateKey, dateKeySchema } from '@src/shared/date/date-key';
import { completionRateSchema } from '@src/shared/domains/completion-rate.model';
import { groupBy, keyBy, orderBy, uniqBy } from 'es-toolkit';
import { z } from 'zod';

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

export function findDailyCompletionForDate(
  date: DateKey,
  todos: readonly Todo[],
): DailyCompletionSummary | null {
  const dayTodos = todos.filter((todo) => TodoPolicy.isTodoOnDate(todo, date));
  if (dayTodos.length === 0) {
    return null;
  }
  return createDailyCompletionSummary({
    date,
    totalTodos: dayTodos.length,
    completedTodos: dayTodos.filter((todo) => todo.completed).length,
    categoryBreakdown: countTodosByCategory(dayTodos),
  });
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

  withoutTodos(
    completion: DailyCompletionSummary,
    removedTodos: readonly Todo[],
  ): DailyCompletionSummary | null {
    const removed = removedTodos.filter((todo) => TodoPolicy.isTodoOnDate(todo, completion.date));
    if (removed.length === 0) {
      return completion;
    }
    const totalTodos = completion.totalTodos - removed.length;
    if (totalTodos <= 0) {
      return null;
    }
    const removedCompletedCount = removed.filter((todo) => todo.completed).length;
    return createDailyCompletionSummary({
      date: completion.date,
      totalTodos,
      completedTodos: Math.max(completion.completedTodos - removedCompletedCount, 0),
      categoryBreakdown: subtractRemovedTodos(completion.categoryBreakdown, removed),
    });
  },
};
