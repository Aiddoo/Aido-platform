import { getInkColor } from '@src/shared/utils/ink-color';
import { Path } from 'react-native-svg';

import { ScallopedShape, type ScallopedShapeProps } from './scalloped-shape';

/** 100×100 도장 안의 체크 */
const CHECK = { d: 'M31 51.5 44.5 65 70 37.5', width: 10.5 } as const;

type ScallopedCheckProps = Required<Pick<ScallopedShapeProps, 'size' | 'color'>>;

/** 찍힌 도장. 끝낸 일과 고른 칸이 같은 모양이다 */
export function ScallopedCheck({ size, color }: ScallopedCheckProps) {
  return (
    <ScallopedShape size={size} color={color}>
      <Path
        d={CHECK.d}
        fill="none"
        stroke={getInkColor(color)}
        strokeWidth={CHECK.width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </ScallopedShape>
  );
}
