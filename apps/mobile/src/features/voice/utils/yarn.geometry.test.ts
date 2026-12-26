import {
  findVoiceYarnFlagX,
  getTanglePoints,
  getVoiceYarnPoints,
  VOICE_YARN,
  YARN,
} from './yarn.geometry';

const SIZE = { width: 400, height: 100 };

describe('getVoiceYarnPoints', () => {
  it('아직 소리가 없으면 실뭉치 자리만 있다', () => {
    // When
    const points = getVoiceYarnPoints([], { ...SIZE, barCount: 0 });

    // Then
    expect(points).toEqual([{ x: 400 * VOICE_YARN.ballXRatio, y: 50 }]);
  });

  it('조용하면 가운데로 곧게 이어진다', () => {
    // When
    const points = getVoiceYarnPoints([0, 0, 0], { ...SIZE, barCount: 3 });

    // Then
    expect(points.map(({ y }) => y)).toEqual([50, 50, 50, 50]);
  });

  it('앞 칸을 버려도 남은 칸의 위아래가 뒤집히지 않는다', () => {
    // Given
    const before = getVoiceYarnPoints([0.5, 0.6, 0.7, 0.8], { ...SIZE, barCount: 4 });

    // When
    const after = getVoiceYarnPoints([0.6, 0.7, 0.8, 0.9], { ...SIZE, barCount: 5 });

    // Then
    expect(Math.sign((after[0]?.y ?? 0) - 50)).toBe(Math.sign((before[1]?.y ?? 0) - 50));
  });

  it('아무리 오래 녹음해도 왼쪽 끝을 조금 넘는 만큼만 그린다', () => {
    // Given
    const levels = Array.from({ length: 1_000 }, () => 1);

    // When
    const points = getVoiceYarnPoints(levels, { ...SIZE, barCount: 1_000 });

    // Then
    expect(points.length).toBeLessThan(400 / VOICE_YARN.step);
    expect(points[0]?.x).toBeLessThanOrEqual(0);
    expect(points.every(({ y }) => 0 <= y && y <= 100)).toBe(true);
  });
});

describe('findVoiceYarnFlagX', () => {
  it.each([
    ['방금 표시한 칸은 실뭉치 바로 뒤에 있다', 9, 288 - VOICE_YARN.step],
    ['왼쪽 끝에 닿은 칸까지 그린다', -22, 0],
    ['왼쪽으로 지나간 칸은 그리지 않는다', -23, null],
  ])('%s', (_name, flagBar, expected) => {
    // When
    const x = findVoiceYarnFlagX(flagBar, { width: 400, barCount: 10 });

    // Then
    expect(x).toBe(expected);
  });
});

describe('getTanglePoints', () => {
  it.each([0, 1, 2])('가닥 %i은 언제 그려도 칸 밖으로 나가지 않는다', (strand) => {
    // When
    const points = [0, 1.7, 60].flatMap((seconds) =>
      getTanglePoints(strand, { size: 140, seconds }),
    );

    // Then
    const inset = YARN.width / 2;
    expect(
      points.every(({ x, y }) => inset <= x && x <= 140 - inset && inset <= y && y <= 140 - inset),
    ).toBe(true);
  });
});
