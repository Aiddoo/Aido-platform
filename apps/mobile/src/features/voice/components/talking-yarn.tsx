import { SECOND_MS } from '@src/shared/constants/time-units';
import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useRebuiltPath } from '@src/shared/hooks/use-rebuilt-path';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useSkiaDensityScale } from '@src/shared/hooks/use-skia-density-scale';
import { useToggleableFrameCallback } from '@src/shared/hooks/use-toggleable-frame-callback';
import { Box } from '@src/shared/ui';
import { type SharedValue, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { Canvas, Group } from 'react-native-skia';

import { AUTO_FINISH_SILENCE_MS } from '../constants/voice.constants';
import {
  getTalkingYarnPoints,
  getYarnThicknessScale,
  TALKING_YARN,
} from '../utils/talking-yarn.geometry';
import { followLevel } from '../utils/waveform.geometry';
import { addYarnLine } from '../utils/yarn.geometry';
import { YarnStroke } from './yarn-stroke';

const MAX_FRAME_MS = 50;
const MIDDLE = { x: 0, y: TALKING_YARN.height / 2 };

interface TalkingYarnProps {
  /** 마이크 소리 크기(0~1) */
  level: SharedValue<number>;
  /** 말이 멈춰 곧 알아서 끝낼 참이다 */
  isQuiet: SharedValue<boolean>;
}

/** 목소리에 흔들리고 말이 멈추면 감기는 실. 움직임을 줄인 화면에서는 소리 크기만큼 굵어진다. 장식이라 화면 읽기에서 빠진다 */
export function TalkingYarn({ level, isQuiet }: TalkingYarnProps) {
  const color = useResolvedColor('text-accent');
  const plyColor = useResolvedColor('text-accent-foreground');
  const densityScale = useSkiaDensityScale();
  const effectLevel = useEffectLevel();
  const isWaving = useIsAnimationActive() && effectLevel === 'full';
  const width = useSharedValue(0);
  const shownLevel = useSharedValue(0);
  const seconds = useSharedValue(0);
  const woundRatio = useSharedValue(0);

  useToggleableFrameCallback(
    (frame) => {
      'worklet';
      const frameMs = Math.min(MAX_FRAME_MS, frame.timeSincePreviousFrame ?? 0);
      seconds.set(seconds.get() + frameMs / SECOND_MS);
      shownLevel.set(followLevel(shownLevel.get(), level.get(), frameMs, TALKING_YARN.follow));
      woundRatio.set(isQuiet.get() ? woundRatio.get() + frameMs / AUTO_FINISH_SILENCE_MS : 0);
    },
    { isActive: isWaving },
  );

  const path = useRebuiltPath(
    () => {
      'worklet';
      return {
        width: width.get(),
        level: shownLevel.get(),
        seconds: seconds.get(),
        woundRatio: woundRatio.get(),
      };
    },
    (builder, { width: canvasWidth, ...moment }) => {
      'worklet';
      addYarnLine(builder, getTalkingYarnPoints(canvasWidth, moment));
    },
  );
  const thickness = useDerivedValue(() => [
    { scaleY: isWaving ? 1 : getYarnThicknessScale(level.get()) },
  ]);

  return (
    <Box
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: TALKING_YARN.height }}
      onLayout={(event) => width.set(event.nativeEvent.layout.width)}
    >
      <Canvas style={{ flex: 1 }}>
        <Group transform={[{ scale: densityScale }]}>
          <Group origin={MIDDLE} transform={thickness}>
            <YarnStroke path={path} color={color} plyColor={plyColor} />
          </Group>
        </Group>
      </Canvas>
    </Box>
  );
}
