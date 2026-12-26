import type { DeviceTraits } from '@src/core/ports/device-traits';

/** 키보드 인셋 애니메이션이 있고 메모리가 넉넉한 기기 */
export function createDeviceTraitsStub(overrides: Partial<DeviceTraits> = {}): DeviceTraits {
  return {
    hasKeyboardInsetAnimation: true,
    isLowMemoryDevice: false,
    ...overrides,
  };
}
