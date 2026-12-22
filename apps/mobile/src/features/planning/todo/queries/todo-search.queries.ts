import { useTodoApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { getNextCursor, selectPageItems } from '@src/shared/query/cursor-page';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { TODO_QUERY_KEYS } from './todo-query-keys';

const FIRST_PAGE_CURSOR: number | undefined = undefined;

export function useGetTodoSearchInfiniteQueryOptions({ term }: { term: string }) {
  const todoApi = useTodoApi();

  return infiniteQueryOptions({
    queryKey: TODO_QUERY_KEYS.search({ term }),
    queryFn: async ({ pageParam, signal }) =>
      unwrap(await todoApi.searchTodos({ term, cursor: pageParam }, signal)),
    initialPageParam: FIRST_PAGE_CURSOR,
    getNextPageParam: getNextCursor,
    select: selectPageItems,
  });
}
