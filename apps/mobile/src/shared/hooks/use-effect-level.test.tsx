import { createTestDi } from '@src/testing/core';
import { createDeviceTraitsStub } from '@src/testing/ports/device-traits.stub';
import { renderScreenHook } from '@src/testing/render';
import { AccessibilityInfo } from 'react-native';

import { type EffectLevel, useEffectLevel } from './use-effect-level';

interface EffectLevelCase {
  isReduceMotionEnabled: boolean;
  isLowMemoryDevice: boolean;
  expected: EffectLevel;
}

const CASES: EffectLevelCase[] = [
  { isReduceMotionEnabled: false, isLowMemoryDevice: false, expected: 'full' },
  { isReduceMotionEnabled: false, isLowMemoryDevice: true, expected: 'light' },
  { isReduceMotionEnabled: true, isLowMemoryDevice: false, expected: 'still' },
  { isReduceMotionEnabled: true, isLowMemoryDevice: true, expected: 'still' },
];

describe('useEffectLevel', () => {
  it.each(CASES)(
    '동작 줄이기 $isReduceMotionEnabled, 메모리 적음 $isLowMemoryDevice이면 $expected다',
    async ({ isReduceMotionEnabled, isLowMemoryDevice, expected }) => {
      // Given
      jest
        .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
        .mockResolvedValue(isReduceMotionEnabled);
      const deviceTraits = createDeviceTraitsStub({ isLowMemoryDevice });

      // When
      const { result } = await renderScreenHook(() => useEffectLevel(), {
        di: createTestDi({ ports: { deviceTraits } }),
      });

      // Then
      expect(result.current).toBe(expected);
    },
  );
});
