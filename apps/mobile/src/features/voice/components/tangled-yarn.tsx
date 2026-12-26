import { SECOND_MS } from '@src/shared/constants/time-units';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useRebuiltPath } from '@src/shared/hooks/use-rebuilt-path';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useSkiaDensityScale } from '@src/shared/hooks/use-skia-density-scale';
import { useToggleableFrameCallback } from '@src/shared/hooks/use-toggleable-frame-callback';
import { Box } from '@src/shared/ui';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { Canvas, Group } from 'react-native-skia';

import { addYarnLine, getTanglePoints } from '../utils/yarn.geometry';
import { YarnStroke } from './yarn-stroke';

const MAX_FRAME_MS = 50;

/** 말을 정리하는 동안 엉킨 채 천천히 도는 실. 장식이라 화면 읽기에서 빠지고, 화면 밖이나 동작 줄이기에서는 멈춘 모습이다 */
export function TangledYarn({ size }: { size: number }) {
  const color = useResolvedColor('text-accent');
  const plyColor = useResolvedColor('text-accent-foreground');
  const isAnimationActive = useIsAnimationActive();
  const densityScale = useSkiaDensityScale();
  const seconds = useSharedValue(0);
  const paths = [
    useStrandPath(0, { size, seconds }),
    useStrandPath(1, { size, seconds }),
    useStrandPath(2, { size, seconds }),
  ];

  useToggleableFrameCallback(
    (frame) => {
      'worklet';
      const frameMs = Math.min(MAX_FRAME_MS, frame.timeSincePreviousFrame ?? 0);
      seconds.set(seconds.get() + frameMs / SECOND_MS);
    },
    { isActive: isAnimationActive },
  );

  return (
    <Box
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <Canvas style={{ flex: 1 }}>
        <Group transform={[{ scale: densityScale }]}>
          {paths.map((path, strand) => (
            <YarnStroke key={strand} path={path} color={color} plyColor={plyColor} />
          ))}
        </Group>
      </Canvas>
    </Box>
  );
}

function useStrandPath(
  strand: number,
  { size, seconds }: { size: number; seconds: SharedValue<number> },
) {
  return useRebuiltPath(
    () => {
      'worklet';
      return seconds.get();
    },
    (builder, elapsedSeconds) => {
      'worklet';
      addYarnLine(builder, getTanglePoints(strand, { size, seconds: elapsedSeconds }));
    },
  );
}
