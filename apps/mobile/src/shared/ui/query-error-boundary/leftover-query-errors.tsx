import { readQueryErrors, resetQueriesFailedWith } from '@src/shared/query/failed-queries';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useLayoutEffect, useState } from 'react';

/** 경계가 마운트되기 전에 실패해 캐시에 남은 조회 오류. 그 경계 안에서 다시 받아 본 적이 없다 */
interface LeftoverQueryErrors {
  has: (error: unknown) => boolean;
  /** 그 오류를 낸 조회를 새로 받게 한다. 한 오류는 한 번뿐이라 같은 오류가 다시 던져지면 fallback을 보인다 */
  clear: (error: unknown) => void;
}

export type QueryErrorResetScope = 'own' | 'parent';

/** `resetScope="parent"`인 안쪽 경계가 바깥 경계의 남은 오류를 함께 쓴다 */
export const LeftoverQueryErrorsContext = createContext<LeftoverQueryErrors>({
  has: () => false,
  clear: () => undefined,
});

export function useLeftoverQueryErrors(resetScope: QueryErrorResetScope): LeftoverQueryErrors {
  const client = useQueryClient();
  const parentErrors = use(LeftoverQueryErrorsContext);
  const [errors, setErrors] = useState(() =>
    resetScope === 'own' ? readQueryErrors(client) : new Set<unknown>(),
  );

  if (resetScope === 'parent') {
    return parentErrors;
  }
  return {
    has: (error) => errors.has(error),
    clear: (error) => {
      // 경계 reset만으로는 같은 범위의 형제 조회 effect가 먼저 지워(`clearReset`) 다시 받지 않을 수 있다
      resetQueriesFailedWith(client, error);
      setErrors((current) => new Set([...current].filter((leftover) => leftover !== error)));
    },
  };
}

/** 화면에 그려지기 전에 경계를 풀어 fallback 대신 로딩이 바로 보인다 */
export function RetryLeftoverQueryError({ onRetry }: { onRetry: () => void }) {
  useLayoutEffect(() => {
    onRetry();
  }, [onRetry]);

  return null;
}
