import { useDeviceTraits } from '@src/shared/di/shared-di-context';

import { useIsReduceMotionEnabled } from './use-is-reduce-motion-enabled';

/** full은 모두, light는 메모리가 적은 기기라 짧고 가볍게, still은 동작 줄이기라 끝 모습만 그린다 */
export type EffectLevel = 'full' | 'light' | 'still';

/** 꾸밈 효과의 단계. Skia Canvas 안에서는 Context를 읽지 못하므로 밖에서 읽어 넘긴다 */
export function useEffectLevel(): EffectLevel {
  const isReduceMotionEnabled = useIsReduceMotionEnabled();
  const { isLowMemoryDevice } = useDeviceTraits();

  if (isReduceMotionEnabled) {
    return 'still';
  }
  return isLowMemoryDevice ? 'light' : 'full';
}
