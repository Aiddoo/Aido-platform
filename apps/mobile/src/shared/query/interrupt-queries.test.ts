import { createPendingResponse, createTestQueryClient } from '@src/testing/core';

import { interruptQueries } from './interrupt-queries';

const LISTS_KEY = ['memo', 'list'] as const;
const FRESH_KEY = [...LISTS_KEY, 'fresh'] as const;
const STALE_KEY = [...LISTS_KEY, 'stale'] as const;
const FETCHING_KEY = [...LISTS_KEY, 'fetching'] as const;

describe('interruptQueries', () => {
  it('받던 조회를 멈추고, 낡았거나 받던 조회의 키만 돌려준다', async () => {
    // Given
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(FRESH_KEY, 'fresh');
    queryClient.setQueryData(STALE_KEY, 'stale');
    await queryClient.invalidateQueries({ queryKey: STALE_KEY });
    queryClient.setQueryData(FETCHING_KEY, 'before');
    const refetch = createPendingResponse('after');
    const fetching = queryClient
      .query({ queryKey: FETCHING_KEY, queryFn: () => refetch.response, staleTime: 0 })
      .catch(() => 'cancelled');

    // When
    const interruptedKeys = await interruptQueries(queryClient, { queryKey: LISTS_KEY });
    refetch.settle();
    await fetching;

    // Then
    expect(interruptedKeys).toEqual([STALE_KEY, FETCHING_KEY]);
    expect(queryClient.getQueryData(FETCHING_KEY)).toBe('before');
  });
});
