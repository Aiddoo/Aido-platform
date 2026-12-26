import type { QueryClient } from '@tanstack/react-query';

import { EntitlementPolicy } from '../domains/entitlement.model';
import { type FeatureQuota } from '../domains/feature-quota.model';
import { ENTITLEMENT_QUERY_KEYS } from './entitlement-query-keys';

export function getCachedEntitlements(queryClient: QueryClient) {
  return queryClient.getQueryData(ENTITLEMENT_QUERY_KEYS.snapshot());
}

/**
 * 남은 한도를 서버 값으로 맞춘다. 앱은 스스로 빼거나 더하지 않는다.
 * 답에 실려 온 값을 쓰고, 싣지 않았으면(null) 다시 묻는다
 */
export async function reflectFeatureQuota(
  queryClient: QueryClient,
  quota: FeatureQuota | null,
): Promise<void> {
  if (quota == null) {
    invalidateEntitlements(queryClient);
    return;
  }
  const queryKey = ENTITLEMENT_QUERY_KEYS.snapshot();
  // 오프라인이라 멈춰 기다리던 조회도 아래에서 함께 끊긴다
  const wasFetching = queryClient.getQueryState(queryKey)?.fetchStatus !== 'idle';
  // 먼저 떠난 조회가 늦게 도착하면 옛 횟수로 덮는다. 멈춘 조회는 앞 값으로 되돌아가므로 끝난 뒤에 쓴다
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(queryKey, (snapshot) =>
    snapshot == null ? snapshot : EntitlementPolicy.withFeatureQuota(snapshot, quota),
  );
  // 멈춘 조회가 새 구독 상태를 싣고 있었을 수 있다. 다시 받는 것은 기다리지 않는다
  if (wasFetching) {
    invalidateEntitlements(queryClient);
  }
}

export function invalidateEntitlements(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: ENTITLEMENT_QUERY_KEYS.snapshot() });
}

/** 앱이 끊은 요청은 서버가 돌려줄 때까지 잠깐 줄어든 채다. 바로 묻지 않고 다음에 보일 때 다시 받게 한다 */
export function markEntitlementsStale(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: ENTITLEMENT_QUERY_KEYS.snapshot(),
    refetchType: 'none',
  });
}
