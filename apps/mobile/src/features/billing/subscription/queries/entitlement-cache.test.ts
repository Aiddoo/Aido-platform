import { createPendingResponse, createTestQueryClient } from '@src/testing/core';

import { createEntitlementSnapshot } from '../__tests__/entitlement.fixtures';
import { EntitlementPolicy, type EntitlementSnapshot } from '../domains/entitlement.model';
import { markEntitlementsStale, reflectFeatureQuota } from './entitlement-cache';
import { ENTITLEMENT_QUERY_KEYS } from './entitlement-query-keys';

const queryKey = ENTITLEMENT_QUERY_KEYS.snapshot();
const createSnapshotWithUsed = (used: number) =>
  createEntitlementSnapshot({ used: { AI_PARSE: used } });

function findServerQuota(used: number) {
  return EntitlementPolicy.findFeatureQuota(createSnapshotWithUsed(used), 'AI_PARSE');
}

function setUp() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(queryKey, createSnapshotWithUsed(0));
  const findUsedCount = () => {
    const snapshot = queryClient.getQueryData(queryKey);
    return snapshot == null ? null : EntitlementPolicy.findUsedCount(snapshot, 'AI_PARSE');
  };
  return { queryClient, findUsedCount };
}

describe('reflectFeatureQuota', () => {
  it('답에 실려 온 횟수를 그대로 쓰고 다시 묻지 않는다', async () => {
    // Given
    const { queryClient, findUsedCount } = setUp();

    // When
    await reflectFeatureQuota(queryClient, findServerQuota(3));

    // Then
    expect(findUsedCount()).toBe(3);
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(false);
  });

  it('먼저 떠난 조회가 늦게 도착해도 새 횟수를 옛 횟수로 덮지 않고, 멈춘 조회는 다시 받게 한다', async () => {
    // Given
    const { queryClient, findUsedCount } = setUp();
    const staleFetch = createPendingResponse<EntitlementSnapshot>(createSnapshotWithUsed(0));
    const fetching = queryClient
      .query({ queryKey, queryFn: () => staleFetch.response, staleTime: 0 })
      .catch(() => null);

    // When
    await reflectFeatureQuota(queryClient, findServerQuota(3));
    staleFetch.settle();
    await fetching;

    // Then
    expect(findUsedCount()).toBe(3);
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });

  it('답에 횟수가 없으면 앱이 짐작해 고치지 않고 다시 묻게 한다', async () => {
    // Given
    const { queryClient, findUsedCount } = setUp();

    // When
    await reflectFeatureQuota(queryClient, null);

    // Then
    expect(findUsedCount()).toBe(0);
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
  });
});

describe('markEntitlementsStale', () => {
  it('끊은 요청 뒤에는 서버가 돌려주기 전의 횟수를 받지 않게 낡음만 표시한다', async () => {
    // Given
    const { queryClient } = setUp();

    // When
    await markEntitlementsStale(queryClient);

    // Then
    expect(queryClient.getQueryState(queryKey)).toMatchObject({
      isInvalidated: true,
      fetchStatus: 'idle',
    });
  });
});
