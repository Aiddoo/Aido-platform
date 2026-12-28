import { useIsAppInBackground } from '@src/shared/hooks/use-is-app-in-background';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useRebuiltPath } from '@src/shared/hooks/use-rebuilt-path';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useSkiaDensityScale } from '@src/shared/hooks/use-skia-density-scale';
import { useToggleableFrameCallback } from '@src/shared/hooks/use-toggleable-frame-callback';
import { useTranslation } from '@src/shared/i18n';
import { Box } from '@src/shared/ui';
import { useEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Circle, Group, Path } from 'react-native-skia';

import {
  appendLevelFrame,
  appendTimelineBar,
  createLevelSampler,
  type LevelSampler,
  withFlagBars,
} from '../../utils/waveform.geometry';
import {
  addYarnLine,
  findVoiceYarnFlagX,
  getVoiceYarnPoints,
  VOICE_YARN,
} from '../../utils/yarn.geometry';
import { YarnStroke } from '../yarn-stroke';

const FLAG = { poleWidth: 2, poleHeight: 18, width: 9, height: 9 } as const;
/** 실뭉치에 감긴 결. 가운데가 원점이다 */
const BALL_GRAIN = 'M-13,-5 Q0,-12 13,-5 M-14.5,1 Q0,-6 14.5,1 M-13.5,7 Q0,0 13.5,7';

interface VoiceYarnProps {
  /** 세션의 0..1 음량. 인식기가 말이 없으면 세션이 0으로 내린다 */
  level: SharedValue<number>;
  isActive: boolean;
  bookmarksMs: readonly number[];
  height: number;
}

/** 실뭉치에서 풀려 왼쪽으로 지나가는 목소리. 소리가 클수록 크게 출렁이고 중요 표시는 깃발로 남는다 */
export function VoiceYarn({ level, isActive, bookmarksMs, height }: VoiceYarnProps) {
  const { t } = useTranslation('voiceNote');
  const yarnColor = useResolvedColor('text-on-sky');
  const grainColor = useResolvedColor('text-accent-hero');
  const densityScale = useSkiaDensityScale();
  const width = useSharedValue(0);
  const { levels, barCount, shift, rotation } = useVoiceLevels({ level, isActive });
  const flagBars = useFlagBars(barCount, bookmarksMs);

  const strandPath = useRebuiltPath(
    () => {
      'worklet';
      return { levels: levels.get(), barCount: barCount.get(), width: width.get() };
    },
    (builder, timeline) => {
      'worklet';
      addYarnLine(builder, getVoiceYarnPoints(timeline.levels, { ...timeline, height }));
    },
  );
  const flagPath = useRebuiltPath(
    () => {
      'worklet';
      return { barCount: barCount.get(), width: width.get() };
    },
    (builder, timeline) => {
      'worklet';
      for (const flagBar of flagBars) {
        const x = findVoiceYarnFlagX(flagBar, timeline);
        if (x != null) {
          builder.addRect({ x, y: 0, width: FLAG.poleWidth, height: FLAG.poleHeight });
          builder
            .moveTo(x + FLAG.poleWidth, 0)
            .lineTo(x + FLAG.poleWidth + FLAG.width, FLAG.height / 2)
            .lineTo(x + FLAG.poleWidth, FLAG.height)
            .close();
        }
      }
    },
  );

  const strandTransform = useDerivedValue(() => [{ translateX: shift.get() }]);
  const ballTransform = useDerivedValue(() => [
    { translateX: width.get() * VOICE_YARN.ballXRatio },
    { translateY: height / 2 },
    { rotate: rotation.get() },
  ]);

  return (
    <Box
      accessibilityRole="image"
      accessibilityLabel={t('waveform.a11y')}
      style={{ height }}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => width.set(nativeEvent.layout.width)}
    >
      <Canvas style={{ flex: 1 }}>
        <Group transform={[{ scale: densityScale }]}>
          <Group transform={strandTransform}>
            <YarnStroke path={strandPath} color={yarnColor} plyColor={grainColor} />
            <Path path={flagPath} color={yarnColor} />
          </Group>
          <Group transform={ballTransform}>
            <Circle r={VOICE_YARN.ballRadius} color={yarnColor} />
            <Path path={BALL_GRAIN} style="stroke" strokeWidth={2} color={grainColor} />
          </Group>
        </Group>
      </Canvas>
    </Box>
  );
}

interface VoiceLevels {
  /** 최근 소리 크기(오래된 순). 길이는 `VOICE_YARN.maxLevels`를 넘지 않는다 */
  levels: SharedValue<readonly number[]>;
  /** 녹음을 시작한 뒤 쌓인 칸 수 */
  barCount: SharedValue<number>;
  /** 새 칸이 자리까지 밀려 들어오는 거리 */
  shift: SharedValue<number>;
  rotation: SharedValue<number>;
}

/** 듣는 동안 UI 스레드에서 음량을 칸으로 모은다. JS가 바빠도 실이 멈추지 않고 React가 다시 그리지 않는다 */
function useVoiceLevels({
  level,
  isActive,
}: Pick<VoiceYarnProps, 'level' | 'isActive'>): VoiceLevels {
  const isReducedMotion = useIsReduceMotionEnabled();
  // 값을 모으는 일이라 동작 줄이기·포커스와 무관하게 앱이 백그라운드일 때만 멈춘다
  const isInBackground = useIsAppInBackground();
  const levels = useSharedValue<readonly number[]>([]);
  const barCount = useSharedValue(0);
  const shift = useSharedValue(0);
  const sampler = useSharedValue<LevelSampler>(createLevelSampler());
  // 실이 풀린 길이만큼 뭉치가 구른다
  const rotation = useDerivedValue(() =>
    isReducedMotion ? 0 : (barCount.get() * VOICE_YARN.step - shift.get()) / VOICE_YARN.ballRadius,
  );

  useEffect(() => () => cancelAnimation(shift), [shift]);

  useToggleableFrameCallback(
    (frame) => {
      'worklet';
      const next = appendLevelFrame(
        sampler.get(),
        level.get(),
        frame.timeSincePreviousFrame ?? 0,
        VOICE_YARN.intervalMs,
      );
      sampler.set(next.sampler);
      if (next.bar == null) {
        return;
      }
      levels.set(appendTimelineBar(levels.get(), next.bar, VOICE_YARN.maxLevels));
      barCount.set(barCount.get() + 1);
      if (!isReducedMotion) {
        shift.set(VOICE_YARN.step);
        shift.set(withTiming(0, { duration: VOICE_YARN.intervalMs, easing: Easing.linear }));
      }
    },
    { isActive: isActive && !isInBackground },
  );

  return { levels, barCount, shift, rotation };
}

function useFlagBars(barCount: SharedValue<number>, bookmarksMs: readonly number[]) {
  const [flagBars, setFlagBars] = useState<ReadonlyMap<number, number>>(new Map());

  useEffect(() => {
    const currentBarIndex = barCount.get() - 1;
    // oxlint-disable-next-line react/set-state-in-effect -- 표시를 남긴 순간의 칸을 보존한다
    setFlagBars((previous) => withFlagBars(previous, bookmarksMs, currentBarIndex));
  }, [barCount, bookmarksMs]);

  return [...flagBars.values()];
}
