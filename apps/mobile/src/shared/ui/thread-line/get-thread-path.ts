import { clamp } from 'es-toolkit';

/** 실의 굵기와 굽이. 도장 테두리와 같은 굵기다 */
export const THREAD = { width: 2, bendRadius: 16 } as const;

interface ThreadBend {
  /** 부모에서 내려오는 실의 가운데 */
  x: number;
  /** 실이 닿는 곳. 딸린 줄 도장의 왼쪽 테두리 */
  toX: number;
  /** 실이 닿는 높이. 줄 위에서 잰다 */
  y: number;
}

/** 줄의 왼쪽 위에서 시작해 옆으로 굽어 딸린 줄에 닿는 길. 그림의 왼쪽 끝은 실의 왼쪽 테두리다 */
export interface ThreadPath {
  left: number;
  width: number;
  height: number;
  d: string;
}

/** 자리가 굽이보다 좁으면 굽이를 줄여 실이 되돌아가지 않게 한다 */
export function getThreadPath({ x, toX, y }: ThreadBend): ThreadPath {
  const halfWidth = THREAD.width / 2;
  const reach = Math.max(toX - x, 0);
  const radius = clamp(THREAD.bendRadius, 0, Math.min(reach, y));

  return {
    left: x - halfWidth,
    width: reach + halfWidth,
    height: y + halfWidth,
    d: `M${halfWidth} 0V${y - radius}A${radius} ${radius} 0 0 0 ${halfWidth + radius} ${y}H${halfWidth + reach}`,
  };
}
