import { getTalkingYarnPoints, getYarnThicknessScale, TALKING_YARN } from './talking-yarn.geometry';

const WIDTH = 300;
const MIDDLE_Y = TALKING_YARN.height / 2;

function getSwing(points: { y: number }[]) {
  return Math.max(...points.map(({ y }) => Math.abs(y - MIDDLE_Y)));
}

describe('getTalkingYarnPoints', () => {
  it('양 끝은 늘 가운데 높이에 붙어 있다', () => {
    // When
    const points = getTalkingYarnPoints(WIDTH, { level: 1, seconds: 3, woundRatio: 0 });

    // Then
    expect(points[0]).toEqual({ x: 0, y: MIDDLE_Y });
    expect(points.at(-1)?.x).toBe(WIDTH);
    expect(points.at(-1)?.y).toBeCloseTo(MIDDLE_Y);
  });

  it.each([
    ['소리가 가장 커도', 1],
    ['소리가 범위를 넘어도', 5],
  ])('%s 그림 칸을 벗어나지 않는다', (_name, level) => {
    // When
    const points = getTalkingYarnPoints(WIDTH, { level, seconds: 1.7, woundRatio: 0 });

    // Then
    expect(points.every(({ y }) => 0 <= y && y <= TALKING_YARN.height)).toBe(true);
  });

  it('소리가 커지면 더 크게 흔들린다', () => {
    // Given
    const quiet = getTalkingYarnPoints(WIDTH, { level: 0, seconds: 1, woundRatio: 0 });

    // When
    const loud = getTalkingYarnPoints(WIDTH, { level: 1, seconds: 1, woundRatio: 0 });

    // Then
    expect(getSwing(loud)).toBeGreaterThan(getSwing(quiet));
  });

  it.each([
    ['반쯤 감기면 양쪽에서 똑같이 줄어든다', 0.5, 75, 225],
    ['다 감기면 가운데 한 점이다', 1, 150, 150],
    ['다 감긴 뒤에도 뒤집히지 않는다', 1.4, 150, 150],
  ])('%s', (_name, woundRatio, left, right) => {
    // When
    const points = getTalkingYarnPoints(WIDTH, { level: 0, seconds: 0, woundRatio });

    // Then
    expect(points[0]?.x).toBe(left);
    expect(points.at(-1)?.x).toBe(right);
  });
});

describe('getYarnThicknessScale', () => {
  it.each([
    [0, 1],
    [0.149, 1],
    [0.15, 1.4],
    [0.449, 1.4],
    [0.45, 1.8],
    [1, 1.8],
  ])('소리 %s는 %s배 굵기다', (level, expected) => {
    // When
    const scale = getYarnThicknessScale(level);

    // Then
    expect(scale).toBe(expected);
  });
});
