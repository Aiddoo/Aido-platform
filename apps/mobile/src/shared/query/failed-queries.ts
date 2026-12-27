import type { QueryClient } from '@tanstack/react-query';

export function readQueryErrors(client: QueryClient): ReadonlySet<unknown> {
  return new Set(
    client
      .getQueryCache()
      .getAll()
      .flatMap(({ state }) => (state.error == null ? [] : [state.error])),
  );
}

/** 보여 줄 데이터 없이 이 오류로 끝난 조회를 처음 상태로 되돌려, 다음에 읽는 화면이 새로 받게 한다 */
export function resetQueriesFailedWith(client: QueryClient, error: unknown): Promise<void> {
  return client.resetQueries({
    predicate: ({ state }) => state.error === error && state.data == null,
  });
}

/** 화면이 지금 쓰는 조회 중 실패한 것만 다시 받는다. 이미 다시 받고 있으면 그 요청을 끊지 않고 이어 쓴다 */
export function refetchFailedQueries(client: QueryClient): Promise<void> {
  return client.refetchQueries(
    { type: 'active', predicate: ({ state }) => state.status === 'error' },
    { cancelRefetch: false },
  );
}
