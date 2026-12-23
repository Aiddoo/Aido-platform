import type { AppWindow } from '../adaptive-pane/window-layout';
import { getToastInsets } from './get-toast-insets';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

function createWindow(overrides: Partial<AppWindow>): AppWindow {
  return { width: 402, height: 874, os: 'ios', isDesktop: false, ...overrides };
}

describe('getToastInsets', () => {
  it.each([
    { name: 'iPhone', window: createWindow({}), top: 62 },
    { name: 'Android 휴대폰', window: createWindow({ os: 'android', width: 412 }), top: 48 },
  ])(
    '$name은 날씨 배지와 알림 버튼 자리를 비우고 위쪽은 HeroUI 기본값을 쓴다',
    ({ window, top }) => {
      // When
      const insets = getToastInsets({
        window,
        safeArea: { ...NO_INSETS, top },
        hasTopTabBar: false,
      });

      // Then
      expect(insets).toEqual({ left: 88, right: 68 });
    },
  );

  it.each([
    // 좌우를 비운 폭이 200이면(356 - 88 - 68) 두 버튼 사이, 199면 헤더 아래
    { width: 356, expected: { left: 88, right: 68 } },
    { width: 355, expected: { top: 68, left: 12, right: 12 } },
    { width: 320, expected: { top: 68, left: 12, right: 12 } },
  ])('폭 $width 휴대폰에서 버튼 사이가 좁으면 헤더 아래로 내린다', ({ width, expected }) => {
    // When
    const insets = getToastInsets({
      window: createWindow({ width, height: 568 }),
      safeArea: { ...NO_INSETS, top: 20 },
      hasTopTabBar: false,
    });

    // Then
    expect(insets).toEqual(expected);
  });

  it('iPad는 위쪽 탭 막대 아래, 창 가운데 최대 폭 400에 띄운다', () => {
    // When
    const insets = getToastInsets({
      window: createWindow({ width: 1032, height: 1376 }),
      safeArea: { ...NO_INSETS, top: 28 },
      hasTopTabBar: true,
    });

    // Then
    expect(insets).toEqual({ top: 84, left: 316, right: 316 });
  });

  it('iPad를 좁은 창으로 나누면 탭 막대가 아래에 놓여 휴대폰과 같은 자리에 띄운다', () => {
    // When
    const insets = getToastInsets({
      window: createWindow({ width: 375, height: 1376 }),
      safeArea: { ...NO_INSETS, top: 28 },
      hasTopTabBar: true,
    });

    // Then
    expect(insets).toEqual({ left: 88, right: 68 });
  });

  it.each([
    { name: '막대가 safe area로 오지 않으면 막대 폭을', safeAreaRight: 0, right: 76 },
    { name: 'safe area가 막대보다 넓으면 safe area를', safeAreaRight: 80, right: 92 },
  ])('접은 iPhone Duo는 $name 비우고 위쪽에 간격을 둔다', ({ safeAreaRight, right }) => {
    // When
    const insets = getToastInsets({
      window: createWindow({ width: 466, height: 678 }),
      safeArea: { ...NO_INSETS, right: safeAreaRight },
      hasTopTabBar: false,
    });

    // Then
    expect(insets).toEqual({ top: 12, left: 88, right });
  });

  it('펼친 iPhone Duo는 위쪽에 간격을 두고 창 가운데에 띄운다', () => {
    // When
    const insets = getToastInsets({
      window: createWindow({ width: 966, height: 678 }),
      safeArea: { ...NO_INSETS, right: 64 },
      hasTopTabBar: false,
    });

    // Then
    expect(insets).toEqual({ top: 12, left: 283, right: 283 });
  });
});
