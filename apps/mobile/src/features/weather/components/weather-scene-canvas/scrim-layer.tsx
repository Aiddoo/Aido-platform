import type { PropsWithChildren } from 'react';
import { Group, LinearGradient, Rect, vec } from 'react-native-skia';

/** 하늘 위의 흰 글자가 밝은 하늘과 구름에서도 읽히게 한다. 지명부터 특보까지 고르게 어둡게 하고 그 아래로 서서히 푼다 */
const SCRIM_COLORS = {
  day: ['rgba(0,20,50,0.28)', 'rgba(0,20,50,0.28)', 'rgba(0,20,50,0)', 'rgba(0,20,50,0.16)'],
  night: ['rgba(0,0,0,0.24)', 'rgba(0,0,0,0.24)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.12)'],
} as const;
const SCRIM_POSITIONS = [0, 0.42, 0.78, 1];

interface ScrimLayerProps {
  isDaylight: boolean;
  width: number;
  height: number;
}

export function ScrimLayer({ isDaylight, width, height }: ScrimLayerProps) {
  return (
    <Rect x={0} y={0} width={width} height={height}>
      <LinearGradient
        start={vec(0, 0)}
        end={vec(0, height)}
        colors={[...SCRIM_COLORS[isDaylight ? 'day' : 'night']]}
        positions={SCRIM_POSITIONS}
      />
    </Rect>
  );
}

/** 헤더 버튼 줄 아래에서부터 서서히 보이게 해, 해·달 빛살이 버튼 뒤로 비쳐 모양처럼 보이지 않게 한다. */
const HEADER_FADE = { above: 4, below: 20 } as const;

type BelowHeaderProps = PropsWithChildren<{ contentTop: number; width: number; height: number }>;

export function BelowHeader({ contentTop, width, height, children }: BelowHeaderProps) {
  return (
    <Group layer>
      {children}
      <Rect x={0} y={0} width={width} height={height} blendMode="dstIn">
        <LinearGradient
          start={vec(0, contentTop - HEADER_FADE.above)}
          end={vec(0, contentTop + HEADER_FADE.below)}
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,1)']}
        />
      </Rect>
    </Group>
  );
}
