import { range } from 'es-toolkit';

/** 물결 도장을 그리는 좌표계의 한 변 */
export const SCALLOP_VIEW_SIZE = 100;
const SCALLOP = { waveCount: 10, radius: 47, waveHeight: 3, sampleCount: 200 } as const;

/** 둘레가 물결치는 원 하나를 100×100 좌표로 그린다. 가장 먼 점이 칸의 끝에 닿는다 */
export function getScallopedPath(): string {
  const center = SCALLOP_VIEW_SIZE / 2;
  const points = range(SCALLOP.sampleCount).map((index) => {
    const angle = (index / SCALLOP.sampleCount) * Math.PI * 2;
    const radius = SCALLOP.radius + SCALLOP.waveHeight * Math.cos(angle * SCALLOP.waveCount);
    const x = center + radius * Math.sin(angle);
    const y = center - radius * Math.cos(angle);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });

  return `M${points.join('L')}Z`;
}
