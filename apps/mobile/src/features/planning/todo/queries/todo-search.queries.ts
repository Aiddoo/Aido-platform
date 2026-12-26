import { useTodoApi, useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { selectPageItems } from '@src/shared/query/cursor-page';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { type TodoSearch, TodoSearchPagePolicy } from '../domains/todo-search.model';
import { TODO_QUERY_KEYS } from './todo-query-keys';

const FIRST_PAGE_CURSOR: number | undefined = undefined;

export function useGetTodoSearchInfiniteQueryOptions({ term, sort }: TodoSearch) {
  const todoApi = useTodoApi();
  const todoDeletionSession = useTodoDeletionSession();

  return infiniteQueryOptions({
    queryKey: TODO_QUERY_KEYS.search({ term, sort }),
    queryFn: ({ pageParam, signal }) =>
      todoDeletionSession.read(
        async () => unwrap(await todoApi.searchTodos({ term, sort, cursor: pageParam }, signal)),
        (page, deletions) => TodoSearchPagePolicy.withoutDeletedTodos(page, deletions),
      ),
    initialPageParam: FIRST_PAGE_CURSOR,
    getNextPageParam: (_page, pages) => TodoSearchPagePolicy.findNextCursor(pages) ?? undefined,
    select: selectPageItems,
  });
}
