import type { TodoCategory } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useGetTodoResourceLimitsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useSuspenseQuery } from '@tanstack/react-query';
import { keyBy } from 'es-toolkit';

import type { TodoImportPlacement } from '../domains/todo-import-placement.model';
import { type TodoImportPlan, TodoImportPlanPolicy } from '../domains/todo-import-plan.model';
import { createDefaultTarget, type TodoImportTarget } from '../domains/todo-import-target.model';
import { useNewCategoryDefaults } from './use-new-category-defaults';

interface TodoImportPlacementsInput {
  plan: TodoImportPlan;
  /** false면 받아 둔 카테고리·한도를 그대로 읽고 다시 받지 않는다. 앞 단계가 보인 수를 다시 보일 때 쓴다 */
  refetchOnMount?: boolean;
}

interface TodoImportPlacements {
  categoriesById: Readonly<Record<number, TodoCategory>>;
  defaultTarget: TodoImportTarget;
  placements: TodoImportPlacement[];
}

// 기본 카테고리가 정해져야 한도를 물을 id가 정해진다. 행마다 구독하지 않고 목록이 한 번만 읽는다.
export function useSuspenseTodoImportPlacements({
  plan,
  refetchOnMount = true,
}: TodoImportPlacementsInput): TodoImportPlacements {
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

  return {
    categoriesById: keyBy(categoriesResult.categories, (category) => category.id),
    defaultTarget,
    placements: TodoImportPlanPolicy.calculatePlacements(plan, { defaultTarget, categoryLimits }),
  };
}
