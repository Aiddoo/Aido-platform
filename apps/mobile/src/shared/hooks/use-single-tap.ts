import { throttle } from 'es-toolkit';
import { useEffect, useState } from 'react';
import useLatestCallback from 'use-latest-callback';

/** 손가락이 두 번 튀는 시간. 이 안에 들어온 반복 탭은 같은 한 번으로 본다. */
export const TAP_GUARD_MS = 600;

/** 같은 동작의 연타만 무시한다. 서로 다른 동작이나 화면에는 영향을 주지 않는다. */
export function useSingleTap<TapArguments extends unknown[]>(
  onTap: (...tapArguments: TapArguments) => void,
): (...tapArguments: TapArguments) => void {
  const latestTap = useLatestCallback(onTap);
  const [throttledTap] = useState(() => throttle(latestTap, TAP_GUARD_MS, { edges: ['leading'] }));
  useEffect(() => throttledTap.cancel, [throttledTap]);
  return throttledTap;
}
