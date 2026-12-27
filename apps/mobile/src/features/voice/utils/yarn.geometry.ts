import type { SkPathBuilder } from 'react-native-skia';

export const YARN = {
  width: 7,
  /** 실 위의 꼬임. 바탕 실보다 가늘고 띄엄띄엄하다 */
  ply: { width: 4.4, intervals: [2.4, 4.4] },
} as const;

/** 목소리가 실로 남는 줄 */
export const VOICE_YARN = {
  /** 소리 한 칸의 가로 길이와 모으는 시간. 1초에 60pt쯤 풀린다 */
  step: 9,
  intervalMs: 150,
  ballRadius: 15,
  /** 실뭉치가 놓이는 가로 자리. 왼쪽으로 지나간 목소리가 남는다 */
  ballXRatio: 0.72,
  /** 녹음 중 들고 있는 칸 수. 가장 넓은 화면의 실뭉치 왼쪽을 채우고 남는 고정 길이다 */
  maxLevels: 160,
  /** 소리가 가장 클 때 가운데에서 벗어나는 높이의 비율 */
  swingRatio: 0.4,
} as const;

/** 엉킨 실뭉치 한 가닥의 모양 */
const TANGLE = {
  points: 90,
  baseRadius: 0.53,
  radiusSwing: 0.3,
  horizontalStretch: 1.12,
} as const;

interface YarnPoint {
  x: number;
  y: number;
}

/** 점과 점 사이의 가운데를 지나는 곡선. 꺾인 자리가 없어 실처럼 보인다 */
export function addYarnLine(builder: SkPathBuilder, points: readonly YarnPoint[]) {
  'worklet';
  const first = points[0];
  if (first == null) {
    return;
  }
  builder.moveTo(first.x, first.y);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    if (point != null) {
      builder.quadTo(
        point.x,
        point.y,
        next == null ? point.x : (point.x + next.x) / 2,
        next == null ? point.y : (point.y + next.y) / 2,
      );
    }
  }
}

/** 오래된 순의 소리 크기를 실뭉치까지 이어지는 점으로 바꾼다. `barCount`는 지금까지 쌓인 칸 수라, 앞 칸을 버려도 위아래가 뒤집히지 않는다 */
export function getVoiceYarnPoints(
  levels: readonly number[],
  { width, height, barCount }: { width: number; height: number; barCount: number },
): YarnPoint[] {
  'worklet';
  const ballX = width * VOICE_YARN.ballXRatio;
  const middleY = height / 2;
  const points: YarnPoint[] = [];
  const shownCount = Math.min(levels.length, Math.ceil(ballX / VOICE_YARN.step) + 2);
  for (let index = levels.length - shownCount; index < levels.length; index += 1) {
    const stepsFromBall = levels.length - index;
    const direction = (barCount - stepsFromBall) % 2 === 0 ? -1 : 1;
    // 실뭉치에서 막 풀린 두 칸은 낮게 시작해 뭉치에 이어져 보인다
    const swing = (levels[index] ?? 0) * height * VOICE_YARN.swingRatio;
    points.push({
      x: ballX - stepsFromBall * VOICE_YARN.step,
      y: middleY + direction * swing * Math.min(1, stepsFromBall / 2),
    });
  }
  points.push({ x: ballX, y: middleY });
  return points;
}

/** 중요 표시를 꽂을 가로 자리. 이미 왼쪽으로 지나가 버린 칸이면 null이다 */
export function findVoiceYarnFlagX(
  flagBar: number,
  { width, barCount }: { width: number; barCount: number },
): number | null {
  'worklet';
  const x = width * VOICE_YARN.ballXRatio - (barCount - flagBar) * VOICE_YARN.step;
  return x < 0 ? null : x;
}

/** 엉켜서 천천히 도는 가닥. `strand`마다 굽는 자리와 빠르기가 다르다 */
export function getTanglePoints(
  strand: number,
  { size, seconds }: { size: number; seconds: number },
): YarnPoint[] {
  'worklet';
  const center = size / 2;
  // 실 굵기와 옆으로 늘린 만큼 안쪽에 그려 칸 밖으로 나가지 않는다
  const maxRadius = (center - YARN.width / 2) / TANGLE.horizontalStretch;
  const points: YarnPoint[] = [];
  for (let index = 0; index <= TANGLE.points; index += 1) {
    const turn = (index / TANGLE.points) * Math.PI * 2;
    const radius =
      maxRadius *
      (TANGLE.baseRadius +
        TANGLE.radiusSwing * Math.cos(turn * 3.5 + strand * 2.1 + seconds * 0.9));
    const angle = turn * (2 + strand * 0.45) + strand * 2.1 + seconds * 0.35;
    points.push({
      x: center + radius * Math.cos(angle) * TANGLE.horizontalStretch,
      y: center + radius * Math.sin(angle),
    });
  }
  return points;
}
