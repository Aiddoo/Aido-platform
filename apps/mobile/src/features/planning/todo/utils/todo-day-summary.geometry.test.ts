import {
  getCountFontSize,
  getLooseYarn,
  getSentenceBox,
  getWaveCurves,
  getWaveOffset,
  getYarnBall,
  hasRoomForTemperature,
} from './todo-day-summary.geometry';

const WIDTH = 393;

describe('getWaveCurves', () => {
  it('쉴 때는 같은 물결이 위아래로 번갈아 화면 끝까지 이어진다', () => {
    // When
    const curves = getWaveCurves(WIDTH, 1);

    // Then
    expect(curves.at(-1)?.end).toEqual({ x: WIDTH, y: 0 });
    const depths = curves.map(({ control }) => Math.abs(control.y));
    expect(Math.max(...depths) - Math.min(...depths)).toBeLessThan(1);
    expect(curves.every(({ control }, index) => control.y > 0 === (index % 2 === 0))).toBe(true);
  });

  it('지나가는 동안 큰 물결 하나가 왼쪽에서 오른쪽으로 옮겨 간다', () => {
    // When
    const peaks = [0.2, 0.5, 0.8].map((passage) => {
      const depths = getWaveCurves(WIDTH, passage).map(({ control }) => Math.abs(control.y));
      return depths.indexOf(Math.max(...depths));
    });

    // Then
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
    expect(new Set(peaks).size).toBe(3);
  });
});

describe('getYarnBall', () => {
  it('감을수록 오른쪽으로 가고 커지며, 용수철이 넘쳐도 화면 밖으로 나가지 않는다', () => {
    // When
    const [start, half, end, overshot] = [0, 0.5, 1, 1.5].map((rate) => getYarnBall(WIDTH, rate));

    // Then
    expect([start?.x, end?.x]).toEqual([32, WIDTH - 34]);
    expect(half?.scale).toBeGreaterThan(start?.scale ?? Infinity);
    expect(end?.scale).toBeGreaterThan(half?.scale ?? Infinity);
    expect(overshot?.x).toBeLessThan(WIDTH);
    expect(overshot?.scale).toBe(end?.scale);
  });
});

describe('getWaveOffset', () => {
  it.each([1, 0.5])('큰 물결이 지나가는 동안(%p)에도 그린 물결과 같은 높이다', (passage) => {
    // Given
    const curves = getWaveCurves(WIDTH, passage);

    // When
    const offsets = curves.map(({ control }) =>
      getWaveOffset({ x: control.x, width: WIDTH, passage }),
    );

    // Then
    // 이차 곡선의 가운데는 조절점 높이의 절반이다
    for (const [index, { control }] of curves.entries()) {
      expect(offsets[index]).toBeCloseTo(control.y / 2);
    }
  });

  it.each([0, WIDTH, WIDTH + 8])(
    '물결이 시작하고 끝나는 자리와 화면 밖(%p)에서는 평평하다',
    (x) => {
      // When
      const offset = getWaveOffset({ x, width: WIDTH, passage: 1 });

      // Then
      expect(offset).toBeCloseTo(0);
    },
  );
});

describe('getLooseYarn', () => {
  const LOOSE = { startX: 32, width: WIDTH, passage: 1 };

  it('실뭉치에서 시작해 물결을 따라 화면 오른쪽 밖에서 끝난다', () => {
    // When
    const points = getLooseYarn({ ...LOOSE, looseRate: 1 });

    // Then
    expect(points[0]?.x).toBe(32);
    expect(points.at(-1)?.x).toBeGreaterThan(WIDTH);
    expect(points.every(({ x, y }) => y === getWaveOffset({ x, width: WIDTH, passage: 1 }))).toBe(
      true,
    );
  });

  it('다 끝내면 실 끝이 실뭉치 쪽으로 감겨 온다', () => {
    // When
    const ends = [1, 0.6, 0.2].map(
      (looseRate) => getLooseYarn({ ...LOOSE, looseRate }).at(-1)?.x ?? 0,
    );

    // Then
    expect(ends).toEqual([...ends].sort((a, b) => b - a));
    expect(new Set(ends).size).toBe(3);
  });

  it.each([0, 0.01, -0.3])('남은 것이 없으면(%p) 풀린 실도 없다', (looseRate) => {
    // When
    const points = getLooseYarn({ ...LOOSE, looseRate });

    // Then
    expect(points).toEqual([]);
  });
});

describe('hasRoomForTemperature', () => {
  it.each([
    { name: '390pt 보통 글자', width: 390, fontScaleRatio: 1, isFriend: false, expected: true },
    { name: '360pt 보통 글자', width: 360, fontScaleRatio: 1, isFriend: false, expected: true },
    { name: '320pt', width: 320, fontScaleRatio: 1, isFriend: false, expected: false },
    {
      name: '390pt 가장 큰 글자',
      width: 390,
      fontScaleRatio: 1.25,
      isFriend: false,
      expected: false,
    },
    {
      name: '넓은 화면 가장 큰 글자',
      width: 820,
      fontScaleRatio: 1.25,
      isFriend: false,
      expected: true,
    },
    {
      name: '390pt 친구의 하루는 이름이 먼저다',
      width: 390,
      fontScaleRatio: 1,
      isFriend: true,
      expected: false,
    },
    { name: '430pt 친구의 하루', width: 430, fontScaleRatio: 1, isFriend: true, expected: true },
  ])('$name → $expected', ({ width, fontScaleRatio, isFriend, expected }) => {
    // When
    const hasRoom = hasRoomForTemperature({ width, fontScaleRatio, isFriend });

    // Then
    expect(hasRoom).toBe(expected);
  });
});

describe('getCountFontSize', () => {
  it('자릿수가 늘수록 작아져 문장이 한 줄에 남는다', () => {
    // When
    const sizes = ['2', '42', '420', '999+'].map(getCountFontSize);

    // Then
    expect(sizes).toEqual([28, 28, 26, 24]);
  });
});

describe('getSentenceBox', () => {
  const ROOM = { fontScaleRatio: 1, isFriend: false, isHeaderInSideRail: false };
  const occlusion = (x: number, y: number, width: number, height: number) => ({
    kind: 'occlusion' as const,
    frame: { x, y, width, height },
  });

  it.each([
    {
      name: '휴대폰에서는 상태 막대 아래에 두고 그 위의 Dynamic Island는 비키지 않는다',
      area: {
        width: 393,
        headerHeight: 116,
        insets: { top: 62, left: 0, right: 0 },
        reservedRegions: [occlusion(200, 14, 126, 37)],
      },
      box: { top: 62, height: 44, left: 16, width: 193 },
    },
    {
      name: '펼친 iPhone Duo를 세로로 들어 시계가 헤더 줄에 와도 버튼과 같은 줄에 두고 시계를 비킨다',
      area: {
        width: 669,
        headerHeight: 82,
        insets: { top: 82, left: 0, right: 0 },
        reservedRegions: [occlusion(525, 0, 144, 82)],
      },
      box: { top: 28, height: 44, left: 16, width: 325 },
    },
    {
      name: '펼친 iPhone Duo를 가로로 들어 시계와 버튼이 옆 레일로 가면 레일만 비킨다',
      area: {
        width: 951,
        headerHeight: 58,
        isHeaderInSideRail: true,
        insets: { top: 0, left: 0, right: 84 },
        reservedRegions: [occlusion(867, 0, 84, 124)],
      },
      box: { top: 0, height: 58, left: 16, width: 835 },
    },
  ])('$name', ({ area, box }) => {
    // When
    const sentenceBox = getSentenceBox({ ...ROOM, ...area });

    // Then
    expect(sentenceBox).toEqual(box);
  });
});
