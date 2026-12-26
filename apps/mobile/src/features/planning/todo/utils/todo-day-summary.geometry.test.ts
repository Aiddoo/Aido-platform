import {
  getCountFontSize,
  getDaySummaryLayout,
  getLooseYarn,
  getSentenceBox,
  getWaveCurves,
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

describe('getLooseYarn', () => {
  const START = { startX: 32, width: WIDTH, trackWidth: WIDTH };
  /** 실은 고리의 꼭대기에서만 이만큼 올라간다 */
  const countLoops = (points: readonly { y: number }[]) =>
    points.filter(
      ({ y }, index) =>
        y < -5 && y <= (points[index - 1]?.y ?? 0) && y < (points[index + 1]?.y ?? 0),
    ).length;

  it('남은 할 일마다 고리가 하나이고, 열둘을 넘으면 더 그리지 않는다', () => {
    // When
    const loops = [1, 3, 12, 40].map((loopCount) =>
      countLoops(getLooseYarn({ ...START, loopCount })),
    );

    // Then
    expect(loops).toEqual([1, 3, 12, 12]);
  });

  it('실뭉치에서 시작해 화면 오른쪽 밖에서 끝난다', () => {
    // When
    const points = getLooseYarn({ ...START, loopCount: 2 });

    // Then
    expect(points[0]).toEqual({ x: 32, y: 0 });
    expect(points.at(-1)?.x).toBeGreaterThan(WIDTH);
  });

  it('옆 레일이 덮는 폭에는 고리를 두지 않고 실만 끝까지 잇는다', () => {
    // When
    const points = getLooseYarn({ ...START, trackWidth: 300, loopCount: 4 });

    // Then
    expect(Math.max(...points.filter(({ y }) => y < -5).map(({ x }) => x))).toBeLessThan(300);
    expect(points.at(-1)?.x).toBeGreaterThan(WIDTH);
  });

  it.each([0, 0.01, -0.3])('남은 것이 없으면(%p) 풀린 실도 없다', (loopCount) => {
    // When
    const points = getLooseYarn({ ...START, loopCount });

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
    expect(sizes).toEqual([35, 35, 32, 28]);
  });
});

describe('getDaySummaryLayout', () => {
  it.each([
    { name: '휴대폰', headerHeight: 116, insetTop: 62, height: 142 },
    {
      name: '접은 iPhone Duo는 헤더가 높아도 문장 바로 아래에서 끝난다',
      headerHeight: 82,
      insetTop: 0,
      height: 94,
    },
    {
      name: '펼친 iPhone Duo를 세로로 들어 시계가 헤더 줄에 온다',
      headerHeight: 82,
      insetTop: 82,
      height: 94,
    },
    {
      name: '헤더가 아주 높으면 아래 내용이 헤더 밑으로 들어가지 않는다',
      headerHeight: 140,
      insetTop: 0,
      height: 140,
    },
  ])('$name', ({ headerHeight, insetTop, height }) => {
    // When
    const layout = getDaySummaryLayout({ headerHeight, insets: { top: insetTop } });

    // Then
    expect(layout.height).toBe(height);
    expect(layout.yarnY).toBeLessThan(layout.waveY);
    expect(layout.waveY).toBeLessThan(layout.height);
  });
});

describe('getSentenceBox', () => {
  const ROOM = { fontScaleRatio: 1, isFriend: false };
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
      box: { top: 62, height: 54, left: 16, width: 193 },
    },
    {
      name: '펼친 iPhone Duo를 세로로 들어 시계가 헤더 줄에 오면 높이를 잃지 않고 시계를 비킨다',
      area: {
        width: 669,
        headerHeight: 82,
        insets: { top: 82, left: 0, right: 0 },
        reservedRegions: [occlusion(525, 0, 144, 82)],
      },
      box: { top: 0, height: 82, left: 16, width: 325 },
    },
    {
      name: '펼친 iPhone Duo를 가로로 들어 시계가 옆 레일로 가면 레일만 비킨다',
      area: {
        width: 951,
        headerHeight: 82,
        insets: { top: 0, left: 0, right: 84 },
        reservedRegions: [occlusion(867, 0, 84, 124)],
      },
      box: { top: 0, height: 82, left: 16, width: 667 },
    },
  ])('$name', ({ area, box }) => {
    // When
    const sentenceBox = getSentenceBox({ ...ROOM, ...area });

    // Then
    expect(sentenceBox).toEqual(box);
  });
});
