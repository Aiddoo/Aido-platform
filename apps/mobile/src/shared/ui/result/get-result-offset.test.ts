import { getResultOffset } from './get-result-offset';

describe('getResultOffset', () => {
  it('탭이 있는 화면에서도 그림이 같은 높이에 온다', () => {
    // Given
    const screen = { windowHeight: 852, headerHeight: 111 };
    const tabsHeight = 56;

    // When
    const plain = getResultOffset({ ...screen, offsetTop: 0 });
    const belowTabs = getResultOffset({ ...screen, offsetTop: tabsHeight });

    // Then
    expect(belowTabs + tabsHeight).toBeCloseTo(plain);
  });

  it('낮은 화면에서도 위쪽 여백을 16은 남긴다', () => {
    // When
    const offset = getResultOffset({ windowHeight: 320, headerHeight: 64, offsetTop: 120 });

    // Then
    expect(offset).toBe(16);
  });
});
