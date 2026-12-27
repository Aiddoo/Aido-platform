import type { SharedValue } from 'react-native-reanimated';
import { DashPathEffect, Path, type SkPath } from 'react-native-skia';

import { YARN } from '../utils/yarn.geometry';

interface YarnStrokeProps {
  path: SharedValue<SkPath>;
  color: string;
  /** 실의 꼬임. 실보다 짙거나 옅은 색이다 */
  plyColor: string;
}

/** Skia `Canvas` 안에 그리는 실 한 가닥 */
export function YarnStroke({ path, color, plyColor }: YarnStrokeProps) {
  return (
    <>
      <Path
        path={path}
        style="stroke"
        strokeWidth={YARN.width}
        strokeCap="round"
        strokeJoin="round"
        color={color}
      />
      <Path path={path} style="stroke" strokeWidth={YARN.ply.width} color={plyColor} opacity={0.4}>
        <DashPathEffect intervals={[...YARN.ply.intervals]} />
      </Path>
    </>
  );
}
