import type { TodoCategoryQueryCache } from '@src/features/planning/category/queries/todo-category-cache';
import {
  invalidateCategorizedTodos,
  invalidateTodoDependentQueries,
  invalidateWidgetSummary,
} from '@src/features/planning/todo/queries/todo-cache';
import type { QueryClient } from '@tanstack/react-query';

export function createTodoCategoryQueryCache(queryClient: QueryClient): TodoCategoryQueryCache {
  return {
    settleUpdated: () => {
      invalidateCategorizedTodos(queryClient);
    },
    settleDeleted: () => {
      invalidateCategorizedTodos(queryClient);
      invalidateTodoDependentQueries(queryClient);
    },
    settleReordered: () => {
      invalidateWidgetSummary(queryClient);
    },
  };
}
