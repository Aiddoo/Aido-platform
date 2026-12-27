import { ANIMATION } from '@src/shared/constants/animation';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useRebuiltPath } from '@src/shared/hooks/use-rebuilt-path';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { Box } from '@src/shared/ui';
import { useEffect, useRef } from 'react';
import {
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, Circle, DashPathEffect, Group, Path } from 'react-native-skia';

import {
  type getDaySummaryLayout,
  getLooseYarn,
  getWaveCurves,
  getWaveOffset,
  getYarnBall,
  YARN_BALL_RADIUS,
} from '../../utils/todo-day-summary.geometry';
import type { YarnProgress } from '../../utils/todo-day-summary.view-model';

const THREAD_WIDTH = 3.5;
/** 흰 실 위에 얹어 꼬인 결을 내는 점선 */
const TWIST = { width: 2, dashes: [1.6, 3], opacity: 0.3 };
const BALL_GROOVES = {
  path: 'M-9.4 -7.2Q0 -1.3 9.4 -7.2M-9.4 -2.2Q0 3.7 9.4 -2.2M-9.4 2.8Q0 8.7 9.4 2.8',
  width: 2,
  opacity: 0.45,
} as const;

/** 같은 날의 할 일을 끝내면 통통 감기고, 다른 날로 옮기면 튀지 않고 굴러간다 */
const WINDING_SPRING = { mass: 1, stiffness: 230, damping: 17 };
const ROLLING_SPRING = { mass: 1, stiffness: 280, damping: 30 };
const YARN_MOTION = {
  full: {
    wind: (value) => withSpring(value, WINDING_SPRING),
    roll: (value) => withSpring(value, ROLLING_SPRING),
  },
  light: {
    wind: (value) => withTiming(value, { duration: ANIMATION.durationMs.normal }),
    roll: (value) => withTiming(value, { duration: ANIMATION.durationMs.normal }),
  },
  still: { wind: (value) => value, roll: (value) => value },
} as const satisfies Record<EffectLevel, Record<'wind' | 'roll', (value: number) => number>>;

/** 할 일을 끝낸 순간의 큰 물결과, 다 끝냈을 때 공이 튀어 오르는 것 */
const HAS_CELEBRATION = { full: true, light: false, still: false } as const satisfies Record<
  EffectLevel,
  boolean
>;
const WAVE_TIMING = { duration: 760, easing: Easing.out(Easing.quad) };
const HOP = {
  height: 8,
  /** 공이 줄 끝까지 굴러간 다음에 튄다 */
  delayMs: 420,
  rise: { duration: 190, easing: Easing.out(Easing.quad) },
  landing: { mass: 1, stiffness: 260, damping: 9 },
} as const;

interface TodoDaySummaryBackgroundProps {
  layout: ReturnType<typeof getDaySummaryLayout>;
  /** 누구의 어느 날인지. 같은 날에 수가 바뀌면 감기고, 다른 날이나 다른 사람으로 옮기면 굴러간다 */
  dayKey: string;
  /** 아직 모르면 null이라 물결만 그린다 */
  progress: YarnProgress | null;
}

/** 머리의 주황 바탕. 물결을 타는 실뭉치는 할 일을 끝낼 때마다 오른쪽으로 굴러가며 풀린 실을 감는다 */
export function TodoDaySummaryBackground({
  layout: { yarnY, waveY, groundHeight, height },
  dayKey,
  progress,
}: TodoDaySummaryBackgroundProps) {
  const window = useAppWindow();
  const [size, handleLayout] = useLayoutSize();
  const width = size?.width ?? window.width;
  // iPhone Duo의 옆 레일은 시계와 버튼이 덮어 실뭉치는 그 앞에서 멈춘다
  const trackWidth = width - useSafeAreaInsets().right;
  const groundColor = useResolvedColor('text-accent-hero');
  const threadColor = useResolvedColor('text-on-sky');
  const { woundRate, looseRate, wavePassage, hop } = useYarnMotion({ dayKey, progress });

  const groundPath = useRebuiltPath(
    () => {
      'worklet';
      return wavePassage.get();
    },
    (builder, passage) => {
      'worklet';
      builder.moveTo(0, 0).lineTo(0, waveY);
      for (const { control, end } of getWaveCurves(width, passage)) {
        builder.quadTo(control.x, waveY + control.y, end.x, waveY + end.y);
      }
      builder.lineTo(width, 0).close();
    },
  );
  const loosePath = useRebuiltPath(
    () => {
      'worklet';
      return {
        startX: getYarnBall(trackWidth, woundRate.get()).x,
        looseRate: looseRate.get(),
        passage: wavePassage.get(),
      };
    },
    (builder, loose) => {
      'worklet';
      const points = getLooseYarn({ ...loose, width });
      if (0 < points.length) {
        builder.addPoly(points, false);
      }
    },
  );
  const ballTransform = useDerivedValue(() => {
    const { x, scale, radians } = getYarnBall(trackWidth, woundRate.get());
    const waveOffset = getWaveOffset({ x, width, passage: wavePassage.get() });
    return [
      { translateX: x },
      { translateY: waveOffset - hop.get() * HOP.height },
      { rotate: radians },
      { scale },
    ];
  });

  return (
    <Box
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={handleLayout}
      className="absolute inset-0"
    >
      {/* 물결은 화면이 뜬 뒤에 그려진다. 그동안 흰 상태 표시줄 글자와 제목이 묻히지 않게 바탕을 먼저 깐다 */}
      <Box className="absolute inset-x-0 top-0 bg-accent-hero" style={{ height: groundHeight }} />
      <Canvas style={{ width, height }}>
        <Path path={groundPath} color={groundColor} />
        {progress != null && (
          <Group transform={[{ translateY: yarnY }]}>
            <Path
              path={loosePath}
              style="stroke"
              strokeWidth={THREAD_WIDTH}
              strokeCap="round"
              strokeJoin="round"
              color={threadColor}
            />
            <Path
              path={loosePath}
              style="stroke"
              strokeWidth={TWIST.width}
              color={groundColor}
              opacity={TWIST.opacity}
            >
              <DashPathEffect intervals={TWIST.dashes} />
            </Path>
            <Group transform={ballTransform}>
              <Circle cx={0} cy={0} r={YARN_BALL_RADIUS} color={threadColor} />
              <Path
                path={BALL_GROOVES.path}
                style="stroke"
                strokeWidth={BALL_GROOVES.width}
                strokeCap="round"
                color={groundColor}
                opacity={BALL_GROOVES.opacity}
              />
            </Group>
          </Group>
        )}
      </Canvas>
    </Box>
  );
}

/** 처음 아는 값은 움직임 없이 그 자리에 놓는다. 화면을 열거나 다시 그려도 저절로 감기지 않는다 */
function useYarnMotion({
  dayKey,
  progress,
}: Pick<TodoDaySummaryBackgroundProps, 'dayKey' | 'progress'>) {
  const effectLevel = useEffectLevel();
  const rate = progress?.woundRate ?? 0;
  const remainingCount = progress?.remainingCount ?? 0;
  const completedCount = progress?.completedCount ?? null;
  const woundRate = useSharedValue(rate);
  const looseEnd = remainingCount > 0 ? 1 : 0;
  const looseRate = useSharedValue(looseEnd);
  const wavePassage = useSharedValue(1);
  const hop = useSharedValue(0);
  const shownRef = useRef<{ dayKey: string; completedCount: number | null } | null>(null);

  useEffect(() => {
    const shown = shownRef.current;
    shownRef.current = { dayKey, completedCount };
    if (completedCount == null) {
      return;
    }
    if (shown?.completedCount == null) {
      woundRate.set(rate);
      looseRate.set(looseEnd);
      return;
    }
    const isSameDay = shown.dayKey === dayKey;
    const move = isSameDay ? YARN_MOTION[effectLevel].wind : YARN_MOTION[effectLevel].roll;
    woundRate.set(move(rate));
    looseRate.set(move(looseEnd));

    const hasFinishedTodo = isSameDay && shown.completedCount < completedCount;
    if (!hasFinishedTodo || !HAS_CELEBRATION[effectLevel]) {
      return;
    }
    wavePassage.set(0);
    wavePassage.set(withTiming(1, WAVE_TIMING));
    if (remainingCount === 0) {
      hop.set(
        withDelay(HOP.delayMs, withSequence(withTiming(1, HOP.rise), withSpring(0, HOP.landing))),
      );
    }
  }, [
    completedCount,
    dayKey,
    effectLevel,
    hop,
    looseEnd,
    looseRate,
    rate,
    remainingCount,
    wavePassage,
    woundRate,
  ]);

  return { woundRate, looseRate, wavePassage, hop };
}
