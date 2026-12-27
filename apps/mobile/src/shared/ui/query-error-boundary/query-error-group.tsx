import { refetchFailedQueries } from '@src/shared/query/failed-queries';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  use,
  useLayoutEffect,
  useState,
} from 'react';

interface QueryErrorGroupValue {
  /** 다시 시도한 횟수. 묶인 경계가 `resetKeys`로 읽어 함께 풀린다 */
  attempt: number;
  /** 본문이 실패해 큰 안내가 떠 있는지 */
  isMainFailed: boolean;
  setMainFailureCount: Dispatch<SetStateAction<number>>;
  retryAll: () => void;
}

const QueryErrorGroupContext = createContext<QueryErrorGroupValue | null>(null);

interface QueryErrorGroupProps {
  children: ReactNode;
}

/** 한 화면의 조회 경계를 묶어 오류 안내를 하나로 모은다. 한 곳의 다시 시도가 실패한 조회를 모두 다시 받는다 */
export function QueryErrorGroup({ children }: QueryErrorGroupProps) {
  const queryClient = useQueryClient();
  const [attempt, setAttempt] = useState(0);
  const [mainFailureCount, setMainFailureCount] = useState(0);

  const retryAll = () => {
    // 경계 없이 `isError`로 그리는 조회는 경계를 풀어도 다시 받지 않는다
    refetchFailedQueries(queryClient);
    setAttempt((current) => current + 1);
  };

  return (
    <QueryErrorGroupContext
      value={{ attempt, isMainFailed: 0 < mainFailureCount, setMainFailureCount, retryAll }}
    >
      {children}
    </QueryErrorGroupContext>
  );
}

export function useQueryErrorGroup() {
  return use(QueryErrorGroupContext);
}

/** 큰 안내가 떠 있는 동안 같은 묶음의 한 줄 안내를 쉬게 한다. 그려지기 전에 알려 둘이 함께 보이는 프레임이 없다 */
export function useMainFailure() {
  const setMainFailureCount = useQueryErrorGroup()?.setMainFailureCount;

  useLayoutEffect(() => {
    setMainFailureCount?.((count) => count + 1);
    return () => setMainFailureCount?.((count) => count - 1);
  }, [setMainFailureCount]);
}
