import type { QueryClient, QueryFilters, QueryKey, Updater } from '@tanstack/react-query';

/**
 * 받아 둔 목록을 고친다. `setQueriesData`는 방금 받은 것처럼 낡음 표시를 지워, 먼저 끝난 변경이 남긴 "다시 받아야 함"이
 * 사라진다. 고치기 전에 낡았던 목록은 다시 표시한다
 */
export function patchQueriesData<TData>(
  queryClient: QueryClient,
  filters: QueryFilters & { queryKey: QueryKey },
  updater: Updater<TData | undefined, TData | undefined>,
) {
  const staleQueries = queryClient
    .getQueryCache()
    .findAll(filters)
    .filter(({ state }) => state.isInvalidated);
  queryClient.setQueriesData<TData>(filters, updater);
  for (const { queryKey } of staleQueries) {
    queryClient.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
  }
}
