import * as AppIcon from 'expo-quick-actions/icon';

import { createExpoAppIconGateway } from './expo-app-icon-gateway';

jest.mock('expo-quick-actions/icon', () => ({
  isSupported: true,
  getIcon: jest.fn(),
  setIcon: jest.fn(),
}));

const nativeModule = jest.mocked(AppIcon);

describe('createExpoAppIconGateway (Android)', () => {
  it.each([
    { nativeName: 'Default', expected: false },
    { nativeName: 'black_cat', expected: true },
  ])(
    '네이티브가 말하는 아이콘이 $nativeName이면 MainActivity 꺼짐은 $expected이다',
    async ({ nativeName, expected }) => {
      // Given
      nativeModule.getIcon?.mockResolvedValue(nativeName);
      const gateway = createExpoAppIconGateway();

      // When
      await gateway.loadMainActivityState();

      // Then
      expect(gateway.isMainActivityDisabled()).toBe(expected);
    },
  );

  it('아이콘을 읽지 못하면 앱이 열리지 않는 쪽을 피해 꺼진 것으로 본다', async () => {
    // Given
    nativeModule.getIcon?.mockRejectedValue(new Error('context lost'));
    const gateway = createExpoAppIconGateway();

    // When
    await gateway.loadMainActivityState();

    // Then
    expect(gateway.isMainActivityDisabled()).toBe(true);
  });

  it('쓰는 중에 다른 아이콘으로 바꾸면 알리고 기본으로 돌아오면 다시 켜진 것으로 본다', async () => {
    // Given
    nativeModule.setIcon?.mockImplementation(async (name) => name ?? null);
    const gateway = createExpoAppIconGateway();
    const states: boolean[] = [];
    gateway.subscribeMainActivityState(() => states.push(gateway.isMainActivityDisabled()));

    // When
    await gateway.changeIcon('black_cat');
    await gateway.changeIcon(null);

    // Then
    expect(states).toEqual([true, false]);
  });
});
