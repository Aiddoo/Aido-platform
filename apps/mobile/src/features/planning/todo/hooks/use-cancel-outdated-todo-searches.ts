import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import type { TodoSearch } from '../domains/todo-search.model';
import { cancelOutdatedTodoSearches } from '../queries/todo-cache';

/** 검색어나 순서가 바뀌면 받던 지난 검색을 멈춘다. 처음 받는 검색은 구독이 없어 TanStack이 스스로 멈추지 않는다 */
export function useCancelOutdatedTodoSearches({
  term,
  sort,
}: Omit<TodoSearch, 'term'> & { term: string | null }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    cancelOutdatedTodoSearches(queryClient, term == null ? null : { term, sort });
  }, [queryClient, sort, term]);
}
