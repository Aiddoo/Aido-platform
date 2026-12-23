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
