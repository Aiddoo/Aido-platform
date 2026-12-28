import {
  notifyManager,
  type QueryClient,
  type QueryFilters,
  type QueryKey,
  type Updater,
} from '@tanstack/react-query';

type CachePatch<TData> = Updater<TData | undefined, TData | undefined>;

// setQueryData는 낡음 표시를 지운다. 이전 변경이 예약한 재조회와 캐시의 원래 수명을 유지한다.
export function patchQueryData<TData>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  updater: CachePatch<TData>,
): void {
  const { queryHash } = queryClient.defaultQueryOptions({ queryKey });
  const query = queryClient.getQueryCache().get(queryHash);
  if (query == null) {
    return;
  }
  const { isInvalidated, dataUpdatedAt } = query.state;
  notifyManager.batch(() => {
    queryClient.setQueryData<TData>(queryKey, updater, { updatedAt: dataUpdatedAt });
    if (isInvalidated) {
      query.invalidate();
    }
  });
}

export function patchQueriesData<TData>(
  queryClient: QueryClient,
  filters: QueryFilters & { queryKey: QueryKey },
  updater: CachePatch<TData>,
): QueryKey[] {
  const matches = queryClient.getQueryCache().findAll(filters);
  notifyManager.batch(() => {
    for (const { queryKey } of matches) {
      patchQueryData<TData>(queryClient, queryKey, updater);
    }
  });
  return matches.map(({ queryKey }) => queryKey);
}
