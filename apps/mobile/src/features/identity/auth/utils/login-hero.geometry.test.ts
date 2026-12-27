import splashYarn from '@src/shared/constants/splash-yarn.json';

import { getLoginHeroGeometry, getLoginWavePath } from './login-hero.geometry';

const PANEL_HEIGHT = 390;

function createSpace(overrides: Partial<Parameters<typeof getLoginHeroGeometry>[0]> = {}) {
  return {
    width: 393,
    height: 852,
    topInset: 59,
    titleHeight: 96,
    panelHeight: PANEL_HEIGHT,
    ...overrides,
  };
}

describe('getLoginHeroGeometry', () => {
  it.each([
    ['iPhone', { width: 393, height: 852 }],
    ['iPad', { width: 1024, height: 1366 }],
    ['펼친 폴더블', { width: 768, height: 900 }],
  ])('세로가 넉넉한 %s에서는 실타래가 스플래시의 자리와 크기 그대로다', (_device, window) => {
    // Given
    const space = createSpace(window);

    // When
    const { yarn, splashYarn: start } = getLoginHeroGeometry(space);

    // Then
    expect(start).toEqual({
      x: window.width / 2,
      y: window.height / 2,
      diameter: splashYarn.diameter,
    });
    expect(yarn).toEqual(start);
  });

  it.each([719, 667, 568])('창 높이가 %ipt면 고양이를 줄여 버튼 자리를 그대로 남긴다', (height) => {
    // Given
    const space = createSpace({ width: 375, height, topInset: 20 });

    // When
    const geometry = getLoginHeroGeometry(space);

    // Then
    expect(geometry.yarn.diameter).toBeLessThan(splashYarn.diameter);
    expect(geometry.yarn.x).toBe(geometry.splashYarn.x);
    expect(geometry.titleBottom).toBeGreaterThanOrEqual(space.topInset + space.titleHeight);
  });

  it('버튼이 들어갈 만큼만 바닥을 올려 화면이 스크롤되지 않는다', () => {
    // Given
    const space = createSpace({ width: 375, height: 667, topInset: 20 });

    // When
    const { panelTop } = getLoginHeroGeometry(space);

    // Then
    expect(panelTop + space.panelHeight).toBe(space.height);
  });

  it('글자가 커서 자리가 모자라면 고양이를 끝까지 줄인 뒤 화면을 아래로 늘인다', () => {
    // Given
    const space = createSpace({ width: 320, height: 568, topInset: 20, panelHeight: 520 });

    // When
    const { panelTop, titleBottom, yarn } = getLoginHeroGeometry(space);

    // Then
    expect(yarn.diameter).toBeGreaterThan(0);
    expect(titleBottom).toBeGreaterThanOrEqual(space.topInset + space.titleHeight);
    expect(panelTop + space.panelHeight).toBeGreaterThan(space.height);
  });

  it.each([320, 393, 1024])(
    '폭 %ipt에서 실은 왼쪽 끝에서 시작해 실타래 아래로 들어간다',
    (width) => {
      // Given
      const space = createSpace({ width });

      // When
      const { strand, yarn } = getLoginHeroGeometry(space);

      // Then
      const yarnLeft = yarn.x - yarn.diameter / 2;
      expect(strand.path.startsWith('M-16 ')).toBe(true);
      expect(strand.box.left).toBe(0);
      expect(strand.box.width).toBeGreaterThan(yarnLeft);
      expect(strand.box.width).toBeLessThan(yarn.x);
    },
  );
});

describe('getLoginWavePath', () => {
  it.each([
    [320, 6],
    [393, 6],
    [1024, 15],
  ])('폭 %ipt를 물결 %i개로 채운다', (width, count) => {
    // When
    const path = getLoginWavePath(width);

    // Then
    expect(path.match(/q/g)).toHaveLength(count);
  });
});
