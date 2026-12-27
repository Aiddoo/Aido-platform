import { clamp } from 'react-native-reanimated';

export const TALKING_YARN = {
  height: 56,
  points: 44,
  /** 조용할 때와 소리가 가장 클 때 가운데에서 벗어나는 높이 */
  swing: { rest: 3, level: 17 },
  /** 출렁이지 않는 화면에서 소리 크기를 보이는 세 굵기. `fromLevel`부터 그 굵기다 */
  thickness: [
    { fromLevel: 0.45, scale: 1.8 },
    { fromLevel: 0.15, scale: 1.4 },
  ],
  /** 소리가 커지고 작아지는 것을 따라가는 빠르기 */
  follow: { attackMs: 60, releaseMs: 220 },
} as const;

const RIPPLES = [
  { turns: 15, speed: -8, share: 0.62 },
  { turns: 27, speed: 5, share: 0.38 },
] as const;
/** 양 끝을 가운데보다 낮게 눌러 실이 매달린 것처럼 보이게 한다 */
const EDGE_EASE = 0.7;

interface TalkingYarnMoment {
  /** 0~1 */
  level: number;
  seconds: number;
  /** 말이 멈춘 뒤 실이 감긴 정도. 1이면 다 감겨 듣기가 끝난다 */
  woundRatio: number;
}

/** 목소리만큼 흔들리고, 말이 멈추면 양 끝에서 가운데로 감기는 실 한 가닥 */
export function getTalkingYarnPoints(
  width: number,
  { level, seconds, woundRatio }: TalkingYarnMoment,
): { x: number; y: number }[] {
  'worklet';
  const left = (width / 2) * clamp(woundRatio, 0, 1);
  const length = width - left * 2;
  const swing = TALKING_YARN.swing.rest + clamp(level, 0, 1) * TALKING_YARN.swing.level;
  const points: { x: number; y: number }[] = [];
  for (let index = 0; index < TALKING_YARN.points; index += 1) {
    const ratio = index / (TALKING_YARN.points - 1);
    // sin(π)가 부동소수로 0보다 조금 작아 제곱하면 NaN이 된다
    const edge = Math.max(0, Math.sin(Math.PI * ratio)) ** EDGE_EASE;
    let ripple = 0;
    for (const { turns, speed, share } of RIPPLES) {
      ripple += Math.sin(ratio * turns + seconds * speed) * share;
    }
    points.push({
      x: left + ratio * length,
      y: TALKING_YARN.height / 2 + ripple * edge * swing,
    });
  }
  return points;
}

/** 움직임을 줄인 화면에서는 출렁이지 않고 소리 크기만큼 세 단계로 굵어진다 */
export function getYarnThicknessScale(level: number): number {
  'worklet';
  for (const { fromLevel, scale } of TALKING_YARN.thickness) {
    if (fromLevel <= level) {
      return scale;
    }
  }
  return 1;
}
