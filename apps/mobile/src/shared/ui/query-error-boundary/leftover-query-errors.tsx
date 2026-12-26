import { readQueryErrors, resetQueriesFailedWith } from '@src/shared/query/failed-queries';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useLayoutEffect, useState } from 'react';

/** 경계가 지금 대상(`resetKeys`)을 보기 전에 실패해 캐시에 남은 조회 오류. 그 대상으로 다시 받아 본 적이 없다 */
interface LeftoverQueryErrors {
  has: (error: unknown) => boolean;
  /** 그 오류를 낸 조회를 새로 받게 한다. 한 오류는 한 번뿐이라 같은 오류가 다시 던져지면 fallback을 보인다 */
  clear: (error: unknown) => void;
  /** 탭·날짜처럼 보는 대상이 바뀌면 경계는 그대로라 캐시에 남은 오류를 다시 읽는다 */
  reread: () => void;
}

export type QueryErrorResetScope = 'own' | 'parent';

/** `resetScope="parent"`인 안쪽 경계가 바깥 경계의 남은 오류를 함께 쓴다 */
export const LeftoverQueryErrorsContext = createContext<Omit<LeftoverQueryErrors, 'reread'>>({
  has: () => false,
  clear: () => undefined,
});

export function useLeftoverQueryErrors(resetScope: QueryErrorResetScope): LeftoverQueryErrors {
  const client = useQueryClient();
  const parentErrors = use(LeftoverQueryErrorsContext);
  const [errors, setErrors] = useState(() =>
    resetScope === 'own' ? readQueryErrors(client) : new Set<unknown>(),
  );

  const isShared = resetScope === 'parent';

  return {
    has: (error) => errors.has(error) || (isShared && parentErrors.has(error)),
    clear: (error) => {
      if (isShared) {
        parentErrors.clear(error);
      }
      // 경계 reset만으로는 같은 범위의 형제 조회 effect가 먼저 지워(`clearReset`) 다시 받지 않을 수 있다
      resetQueriesFailedWith(client, error);
      setErrors((current) => new Set([...current].filter((leftover) => leftover !== error)));
    },
    reread: () => setErrors(readQueryErrors(client)),
  };
}

/** 화면에 그려지기 전에 경계를 풀어 fallback 대신 로딩이 바로 보인다 */
export function RetryLeftoverQueryError({ onRetry }: { onRetry: () => void }) {
  useLayoutEffect(() => {
    onRetry();
  }, [onRetry]);

  return null;
}
