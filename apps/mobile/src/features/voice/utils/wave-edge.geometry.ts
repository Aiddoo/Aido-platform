import { range } from 'es-toolkit';

export const WAVE_EDGE = { height: 14, length: 76 } as const;

/** 위는 곧고 아래가 물결인 띠. 화면 폭이 물결 길이로 나누어떨어지지 않아도 끝까지 덮는다 */
export function getWaveEdgePath(width: number): string {
  const { height, length } = WAVE_EDGE;
  const waves = range(Math.ceil(width / length))
    .map(() => `q${length / 4},${height} ${length / 2},0q${length / 4},${-height} ${length / 2},0`)
    .join('');

  return `M0,0V${height / 2}${waves}V0Z`;
}
