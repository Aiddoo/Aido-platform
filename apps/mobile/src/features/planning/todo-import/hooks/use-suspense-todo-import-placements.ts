import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useGetTodoResourceLimitsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useSuspenseQuery } from '@tanstack/react-query';

import type { TodoImportPlacement } from '../domains/todo-import-placement.model';
import { type TodoImportPlan, TodoImportPlanPolicy } from '../domains/todo-import-plan.model';
import { createDefaultTarget } from '../domains/todo-import-target.model';
import { useNewCategoryDefaults } from './use-new-category-defaults';

interface TodoImportPlacementsInput {
  plan: TodoImportPlan;
  /** false면 받아 둔 카테고리·한도를 그대로 읽고 다시 받지 않는다. 앞 단계가 보인 수를 다시 보일 때 쓴다 */
  refetchOnMount?: boolean;
}

// 고르지 않은 카테고리는 묻지 않고, 넣을 곳 카드·캘린더 줄·요약이 같은 키를 읽어 요청은 한 번이다
export function useSuspenseTodoImportPlacements({
  plan,
  refetchOnMount = true,
}: TodoImportPlacementsInput): TodoImportPlacement[] {
  const newCategoryDefaults = useNewCategoryDefaults();

  const { data: categoriesResult } = useSuspenseQuery({
    ...useGetTodoCategoriesQueryOptions(),
    refetchOnMount,
  });

  const defaultTarget = createDefaultTarget(categoriesResult.categories, newCategoryDefaults);
  const categoryIds = TodoImportPlanPolicy.getLimitCategoryIds(plan, defaultTarget);
  const { data: categoryLimits } = useSuspenseQuery({
    ...useGetTodoResourceLimitsQueryOptions(categoryIds),
    refetchOnMount,
  });

  return TodoImportPlanPolicy.calculatePlacements(plan, { defaultTarget, categoryLimits });
}
