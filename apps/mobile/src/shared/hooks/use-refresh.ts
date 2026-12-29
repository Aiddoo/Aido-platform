import { noop } from 'es-toolkit';
import { useRef, useState } from 'react';

type RefreshTarget = string | number | undefined;
type RefreshState = readonly [isRefreshing: boolean, refresh: () => Promise<void>];

/** 같은 화면에서 조회 대상이 바뀌면 날짜·항목 id를 함께 넘긴다. */
export function useRefresh(refetch: () => Promise<unknown>, target?: RefreshTarget): RefreshState {
  const pending = useRef(new Map<RefreshTarget, Promise<void>>());
  const [refreshing, setRefreshing] = useState<RefreshTarget[]>([]);

  const refresh = () => {
    const requests = pending.current;
    const current = requests.get(target);
    if (current != null) {
      return current;
    }

    // 같은 프레임의 두 번째 당김도 첫 요청을 기다리도록 실행 전에 등록한다.
    const request = Promise.resolve()
      .then(refetch)
      .then(noop)
      .finally(() => {
        requests.delete(target);
        setRefreshing([...requests.keys()]);
      });
    requests.set(target, request);
    setRefreshing([...requests.keys()]);
    return request;
  };

  return [refreshing.includes(target), refresh];
}
