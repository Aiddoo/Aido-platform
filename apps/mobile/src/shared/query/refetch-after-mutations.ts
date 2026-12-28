import {
  hashKey,
  type MutationKey,
  type QueryClient,
  type QueryFilters,
  type QueryKey,
} from '@tanstack/react-query';

interface RefetchTarget {
  mutationKeys: readonly [MutationKey, ...MutationKey[]];
  queryKey: QueryKey;
  exact?: boolean;
}

const pendingRefetches = new WeakMap<QueryClient, Set<string>>();

// 같은 시점의 onSettled는 양쪽 모두 상대를 pending으로 본다. 콜백을 기다리지 않고 실제 종료를 구독한다.
export function refetchAfterMutations(
  queryClient: QueryClient,
  { mutationKeys, queryKey, exact = false }: RefetchTarget,
): Promise<void> {
  const refetch = () =>
    queryClient.refetchQueries(
      { queryKey, exact, type: 'active', predicate: (query) => query.state.isInvalidated },
      { cancelRefetch: false },
    );
  const isIdle = () =>
    mutationKeys.every((mutationKey) => queryClient.isMutating({ mutationKey }) === 0);
  if (isIdle()) {
    return refetch();
  }

  const pending = pendingRefetches.get(queryClient) ?? new Set<string>();
  const key = hashKey([mutationKeys, queryKey, exact]);
  if (pending.has(key)) {
    return Promise.resolve();
  }
  pending.add(key);
  pendingRefetches.set(queryClient, pending);

  const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
    if (
      event.type !== 'removed' &&
      (event.type !== 'updated' || event.mutation.state.status === 'pending')
    ) {
      return;
    }
    if (!isIdle()) {
      return;
    }
    unsubscribe();
    pending.delete(key);
    if (pending.size === 0) {
      pendingRefetches.delete(queryClient);
    }
    refetch();
  });
  return Promise.resolve();
}

// 되돌리기는 즉시 표시한다. 응답을 받는 중에는 그 응답이 표시를 지우지 않도록 취소를 먼저 끝낸다.
export async function markQueriesForRefetch(queryClient: QueryClient, filters: QueryFilters) {
  const hasPendingQuery = queryClient
    .getQueryCache()
    .findAll(filters)
    .some(({ state }) => state.fetchStatus !== 'idle');
  if (hasPendingQuery) {
    await queryClient.cancelQueries(filters);
  }
  return queryClient.invalidateQueries({ ...filters, refetchType: 'none' });
}

export async function invalidateAfterMutations(queryClient: QueryClient, target: RefetchTarget) {
  await markQueriesForRefetch(queryClient, {
    queryKey: target.queryKey,
    exact: target.exact ?? false,
  });
  return refetchAfterMutations(queryClient, target);
}
