import { createPendingResponse, createTestQueryClient } from '@src/testing/core';
import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { noop } from 'es-toolkit';

import { invalidateAfterMutations } from './refetch-after-mutations';
import { settleOverlappingWrite } from './settle-overlapping-write';

const WRITES_KEY = ['preference', 'mutation', 'write'] as const;
const QUERY_KEY = ['preference', 'current'] as const;

/** 같은 묶음의 변경 하나를 띄우고, 끝날 때 `settleOverlappingWrite`가 고른 길을 적는다 */
function startWrite(
  queryClient: QueryClient,
  { needsRefetch, written }: { needsRefetch: boolean; written: string[] },
  response: string,
) {
  const pending = createPendingResponse(response);
  const running = queryClient
    .getMutationCache()
    .build(queryClient, {
      mutationKey: WRITES_KEY,
      mutationFn: () => pending.response,
      onSuccess: (saved: string) =>
        settleOverlappingWrite(queryClient, {
          mutationKey: WRITES_KEY,
          queryKey: QUERY_KEY,
          needsRefetch,
          writeResponse: () => {
            written.push(saved);
            queryClient.setQueryData(QUERY_KEY, saved);
          },
        }),
    })
    .execute(undefined);
  return async () => {
    pending.settle();
    await running;
  };
}

function observe(queryClient: QueryClient) {
  const fetchServer = jest.fn(async () => 'server');
  queryClient.setQueryData(QUERY_KEY, 'optimistic');
  const unsubscribe = new QueryObserver(queryClient, {
    queryKey: QUERY_KEY,
    queryFn: fetchServer,
    staleTime: Infinity,
  }).subscribe(noop);
  return { fetchServer, unsubscribe };
}

describe('settleOverlappingWrite', () => {
  it('세션이 비워진 뒤 이전 변경이 끝나도 새 세션의 조회를 갱신하지 않는다', async () => {
    // Given
    const queryClient = createTestQueryClient();
    const pending = createPendingResponse('previous');
    const cache = queryClient.getMutationCache();
    const running = cache
      .build(queryClient, {
        mutationKey: WRITES_KEY,
        mutationFn: () => pending.response,
      })
      .execute(undefined);
    queryClient.setQueryData(QUERY_KEY, 'previous');
    await invalidateAfterMutations(queryClient, {
      mutationKeys: [WRITES_KEY],
      queryKey: QUERY_KEY,
    });

    // When
    queryClient.clear();
    const { fetchServer, unsubscribe } = observe(queryClient);
    await queryClient.invalidateQueries({ queryKey: QUERY_KEY, refetchType: 'none' });
    pending.settle();
    await running;

    // Then
    expect(fetchServer).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(QUERY_KEY)?.isInvalidated).toBe(true);
    unsubscribe();
  });

  it('혼자 끝난 변경은 응답을 쓰고 다시 받지 않는다', async () => {
    // Given
    const queryClient = createTestQueryClient();
    const { fetchServer, unsubscribe } = observe(queryClient);
    const written: string[] = [];
    const finish = startWrite(queryClient, { needsRefetch: false, written }, 'saved');

    // When
    await finish();

    // Then
    expect(written).toEqual(['saved']);
    expect(fetchServer).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('두 성공 콜백이 함께 실행되어도 보이는 조회를 한 번만 다시 받는다', async () => {
    // Given
    const queryClient = createTestQueryClient();
    const { fetchServer, unsubscribe } = observe(queryClient);
    const written: string[] = [];
    const first = startWrite(queryClient, { needsRefetch: false, written }, 'first');
    const second = startWrite(queryClient, { needsRefetch: true, written }, 'second');

    // When
    await Promise.all([first(), second()]);
    await queryClient.getQueryCache().find({ queryKey: QUERY_KEY })?.promise;

    // Then
    expect(written).toEqual([]);
    expect(fetchServer).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(QUERY_KEY)).toBe('server');
    unsubscribe();
  });

  it('겹친 두 변경은 응답을 쓰지 않고, 앞 변경은 낡음만 표시하고 마지막 변경이 한 번 다시 받는다', async () => {
    // Given
    const queryClient = createTestQueryClient();
    const { fetchServer, unsubscribe } = observe(queryClient);
    const written: string[] = [];
    const finishFirst = startWrite(queryClient, { needsRefetch: false, written }, 'first');
    const finishSecond = startWrite(queryClient, { needsRefetch: true, written }, 'second');

    // When
    await finishSecond();
    const isStaleAfterFirstResponse = queryClient.getQueryState(QUERY_KEY)?.isInvalidated;
    const fetchesAfterFirstResponse = fetchServer.mock.calls.length;
    await finishFirst();
    await queryClient.getQueryCache().find({ queryKey: QUERY_KEY })?.promise;

    // Then
    expect(isStaleAfterFirstResponse).toBe(true);
    expect(fetchesAfterFirstResponse).toBe(0);
    expect(written).toEqual([]);
    expect(fetchServer).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(QUERY_KEY)).toBe('server');
    unsubscribe();
  });
});
