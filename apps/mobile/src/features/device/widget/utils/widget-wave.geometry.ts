import { range } from 'es-toolkit';

/** 물결 하나의 길이. 변을 나눠떨어지게 맞춘다 */
const WAVE_LENGTH = 26;
const MIN_WAVE_COUNT = 2;
/** 물결의 가운데 선이 판 끝에서 들어온 거리 */
const WAVE_INSET = 6;
/** 곡선의 조절점이 가운데 선에서 벗어난 거리. 물결은 그 절반만큼 튀어나온다 */
const WAVE_CONTROL = 8;

/** 한 변이 물결치는 주황 판의 SVG path */
export function getWavePlatePath(
  { width, height }: { width: number; height: number },
  edge: 'bottom' | 'right',
): string {
  const length = edge === 'bottom' ? width : height;
  const count = Math.max(MIN_WAVE_COUNT, Math.round(length / WAVE_LENGTH));
  const step = length / count;

  if (edge === 'right') {
    const x = width - WAVE_INSET;
    const curves = range(count).map(
      (index) =>
        `Q${x + (index % 2 === 0 ? WAVE_CONTROL : -WAVE_CONTROL)} ${(index + 0.5) * step} ${x} ${(index + 1) * step}`,
    );
    return `M0 0H${x}${curves.join('')}H0Z`;
  }

  const y = height - WAVE_INSET;
  const curves = range(count).map(
    (index) =>
      `Q${width - (index + 0.5) * step} ${y + (index % 2 === 0 ? -WAVE_CONTROL : WAVE_CONTROL)} ${width - (index + 1) * step} ${y}`,
  );
  return `M0 0H${width}V${y}${curves.join('')}Z`;
}
