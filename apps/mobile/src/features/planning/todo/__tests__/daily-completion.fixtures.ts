import { completionRate } from '@aido/api/vocabulary';
import { defineFixture } from '@src/testing/fixture';
import { sumBy } from 'es-toolkit';

import {
  categoryCompletionSchema,
  type DailyCompletionSummary,
  dailyCompletionSummarySchema,
} from '../domains/daily-completion.model';

export const createCategoryCompletion = defineFixture(categoryCompletionSchema, {
  categoryId: 1,
  color: '#FF6B43',
  totalTodos: 1,
  completedTodos: 0,
});

/** 서버처럼 그날의 합계가 카테고리별 수의 합과 같다 */
export function createDailyCompletion({
  date,
  categoryBreakdown = [createCategoryCompletion()],
}: {
  date: string;
  categoryBreakdown?: DailyCompletionSummary['categoryBreakdown'];
}): DailyCompletionSummary {
  const totalTodos = sumBy(categoryBreakdown, (category) => category.totalTodos);
  const completedTodos = sumBy(categoryBreakdown, (category) => category.completedTodos);

  return dailyCompletionSummarySchema.parse({
    date,
    totalTodos,
    completedTodos,
    isComplete: totalTodos === completedTodos,
    completionRate: completionRate(completedTodos, totalTodos),
    categoryBreakdown,
  });
}
