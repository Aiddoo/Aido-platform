import { syncTodoImport } from '@src/features/planning/todo-import/queries/todo-import-cache';
import type { TodoImportQueryCache } from '@src/features/planning/todo-import/services/todo-import-upload.session';
import type { QueryClient } from '@tanstack/react-query';

export function createTodoImportQueryCache(queryClient: QueryClient): TodoImportQueryCache {
  return {
    sync: (todoImport) => syncTodoImport(queryClient, todoImport),
  };
}
