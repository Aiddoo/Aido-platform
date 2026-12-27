import type { ReactNode } from 'react';
import Svg, { G, Path } from 'react-native-svg';

import { getScallopedPath, SCALLOP_VIEW_SIZE } from './get-scalloped-path';

const SCALLOPED_PATH = getScallopedPath();
/** 20pt 도장에서 선이 1.5pt쯤 되는 굵기와, 그 선이 칸 밖으로 나가지 않는 크기 */
const LINE = { width: 8.5, scale: 0.88 } as const;

export interface ScallopedShapeProps {
  size: number;
  /** 채우는 색. 없으면 속을 비운다 */
  color?: string;
  /** 테두리 색. 없으면 테두리를 그리지 않는다 */
  lineColor?: string;
  /** 물결 위에 그릴 `react-native-svg` 조각. 좌표는 100×100이다 */
  children?: ReactNode;
}

/** 물결 도장 모양 그림 한 조각. 장식이라 스크린리더가 읽지 않는다 */
export function ScallopedShape({ size, color, lineColor, children }: ScallopedShapeProps) {
  const center = SCALLOP_VIEW_SIZE / 2;

  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${SCALLOP_VIEW_SIZE} ${SCALLOP_VIEW_SIZE}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {color != null && <Path d={SCALLOPED_PATH} fill={color} />}
      {lineColor != null && (
        <G origin={`${center}, ${center}`} scale={LINE.scale}>
          <Path d={SCALLOPED_PATH} fill="none" stroke={lineColor} strokeWidth={LINE.width} />
        </G>
      )}
      {children}
    </Svg>
  );
}
