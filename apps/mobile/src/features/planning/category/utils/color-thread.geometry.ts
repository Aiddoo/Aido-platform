import { range } from 'es-toolkit';

/** 색 막대로 쓰는 굵은 실. 양 끝은 손잡이가 멈추는 자리의 가운데다 */
export const COLOR_THREAD = { height: 56, thickness: 13, knobSize: 40 } as const;
const WAVE = { count: 5, height: 3, stepPt: 3 } as const;

/** 막대 폭에 맞춰 살짝 물결치는 실 한 가닥 */
export function getColorThreadPath(trackWidth: number): string {
  const startX = COLOR_THREAD.knobSize / 2;
  const length = Math.max(0, trackWidth - COLOR_THREAD.knobSize);
  const stepCount = Math.max(1, Math.ceil(length / WAVE.stepPt));
  const points = range(stepCount + 1).map((step) => {
    const progress = step / stepCount;
    const wave = Math.sin(progress * Math.PI * 2 * WAVE.count) * WAVE.height;
    return `${(startX + progress * length).toFixed(1)} ${(COLOR_THREAD.height / 2 + wave).toFixed(1)}`;
  });

  return `M${points.join('L')}`;
}
