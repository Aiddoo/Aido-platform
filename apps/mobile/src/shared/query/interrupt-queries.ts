import type { QueryClient, QueryFilters, QueryKey } from '@tanstack/react-query';

/**
 * 낙관적 값을 덮을 수 있는 조회를 멈추고, 이미 낡았거나 받던 중이던 조회의 키를 돌려준다. 멈춘 자리에 낙관적 값을 쓰면
 * 방금 받은 것처럼 낡음 표시가 지워지므로, 쓰기가 성공해도 이 키는 다시 받아야 한다
 */
export async function interruptQueries(
  queryClient: QueryClient,
  filters: QueryFilters,
): Promise<readonly QueryKey[]> {
  const interruptedKeys = queryClient
    .getQueryCache()
    .findAll(filters)
    .filter(({ state }) => state.isInvalidated || state.fetchStatus !== 'idle')
    .map(({ queryKey }) => queryKey);
  await queryClient.cancelQueries(filters);

  return interruptedKeys;
}
