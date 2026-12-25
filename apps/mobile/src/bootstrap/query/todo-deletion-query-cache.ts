import {
  settleTodoBatchWrite,
  settleTodoDeletions,
} from '@src/features/planning/todo/queries/todo-cache';
import { hideDeletionTarget } from '@src/features/planning/todo/queries/todo-deletion-cache';
import type { TodoDeletionQueryCache } from '@src/features/planning/todo/services/todo-deletion.session';
import type { QueryClient } from '@tanstack/react-query';

export function createTodoDeletionQueryCache(queryClient: QueryClient): TodoDeletionQueryCache {
  return {
    hide: (target) => hideDeletionTarget(queryClient, target),
    settleDeleted: (deletions) => {
      settleTodoDeletions(queryClient, deletions);
    },
    settleRestored: () => {
      settleTodoBatchWrite(queryClient);
    },
  };
}
