import type { TodoPriority } from '@aido/api/vocabulary';
import { getCategoryIconColor } from '@src/features/planning/category/utils/category-color.view-model';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { Box, PawIcon, ScallopedShape } from '@src/shared/ui';
import { range } from 'es-toolkit';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  LayoutAnimationConfig,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { TODO_STAMP_SIZE_PT } from '../utils/todo-row.geometry';

/** 100×100 도장 안의 체크 */
const CHECK = { d: 'M31 51.5 44.5 65 70 37.5', width: 10.5 } as const;

const PRESS_SPRING = { mass: 1, stiffness: 520, damping: 20 } as const;
const PRESS_START = { scale: 1.34, rotate: '-22deg' } as const;
const PRESS_FADE_MS = 60;
/** 발이 도장에 닿을 때까지 */
const PAW_LANDING_MS = 130;

/** 크게 떠 있던 도장이 제자리에 눌린다 */
function createPressEntering(delayMs: number) {
  return () => {
    'worklet';
    return {
      initialValues: {
        opacity: 0,
        transform: [{ scale: PRESS_START.scale }, { rotate: PRESS_START.rotate }],
      },
      animations: {
        opacity: withDelay(delayMs, withTiming(1, { duration: PRESS_FADE_MS })),
        transform: [
          { scale: withDelay(delayMs, withSpring(1, PRESS_SPRING)) },
          { rotate: withDelay(delayMs, withSpring('0deg', PRESS_SPRING)) },
        ],
      },
    };
  };
}

const PRESS_ENTERING = {
  full: createPressEntering(PAW_LANDING_MS),
  light: createPressEntering(0),
  still: undefined,
} as const satisfies Record<EffectLevel, ReturnType<typeof createPressEntering> | undefined>;

interface TodoStampProps {
  isDone: boolean;
  /** 끝낸 도장의 색. 넘기지 않으면 앱의 강조색이다 */
  color?: string;
  priority?: TodoPriority;
  size?: keyof typeof TODO_STAMP_SIZE_PT;
  /** 날씨 하늘처럼 늘 어두운 면 위에서는 onSky로 흰 테두리를 쓴다 */
  tone?: 'surface' | 'onSky';
}

/** 완료 도장 그림. 비었으면 물결 테두리, 끝내면 고양이 발이 카테고리 색 도장을 찍고 간다. 누르기와 이름은 감싸는 쪽이 맡는다 */
export function TodoStamp({
  isDone,
  color,
  priority = 'NONE',
  size = 'md',
  tone = 'surface',
}: TodoStampProps) {
  const effectLevel = useEffectLevel();
  const accentColor = useResolvedColor('text-accent');
  const lineColor = useResolvedColor(
    tone === 'onSky' ? 'text-on-sky' : TODO_PRIORITY_STYLE[priority].stampLine,
  );
  const [pawPressKey, liftPaw] = usePawPress(isDone);
  const sizePt = TODO_STAMP_SIZE_PT[size];
  const stampColor = color ?? accentColor;

  return (
    // 처음부터 끝나 있던 줄은 찍는 움직임 없이 찍힌 모습이다
    <LayoutAnimationConfig skipEntering>
      <Box style={{ width: sizePt, height: sizePt }}>
        <ScallopedShape size={sizePt} lineColor={lineColor} />
        {isDone && (
          <Animated.View entering={PRESS_ENTERING[effectLevel]} style={StyleSheet.absoluteFill}>
            <ScallopedShape size={sizePt} color={stampColor}>
              <Path
                d={CHECK.d}
                fill="none"
                stroke={getCategoryIconColor(stampColor)}
                strokeWidth={CHECK.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </ScallopedShape>
          </Animated.View>
        )}
        {pawPressKey != null && effectLevel === 'full' && (
          <TodoStamp.PawPress
            key={pawPressKey}
            color={stampColor}
            sizePt={sizePt}
            onFinish={liftPaw}
          />
        )}
      </Box>
    </LayoutAnimationConfig>
  );
}

/** 끝낸 순간에만 발을 내린다. 발이 올라가기 전에 다시 끝내면 처음부터 다시 내린다 */
function usePawPress(isDone: boolean): readonly [number | null, () => void] {
  const [wasDone, setWasDone] = useState(isDone);
  const [pressKey, setPressKey] = useState<number | null>(null);

  if (isDone !== wasDone) {
    setWasDone(isDone);
    setPressKey(isDone ? (pressKey ?? 0) + 1 : null);
  }

  return [pressKey, () => setPressKey(null)] as const;
}

const PAW_PRESS_MS = 450;
/** 발이 닿아 있는 때와 올라가기 시작하는 때. 0은 내려오기 시작, 1은 다 올라간 뒤다 */
const PAW_TOUCH = { landing: PAW_LANDING_MS / PAW_PRESS_MS, lifting: 0.44 } as const;
const PAW_SIZE_RATIO = 1.1;
const LIFTED_PAW = { x: 20, y: -30, rotateDeg: 18, scale: 1.22 } as const;

const DOT_COUNT = 7;
const DOT_SIZE_PT = 5;
/** 점이 퍼지는 거리. 도장 크기에 곱한다 */
const DOT_REACH_RATIO = 0.95;
const DOT_START_SCALE = 0.45;

interface TodoStampPawPressProps {
  color: string;
  sizePt: number;
  onFinish: () => void;
}

/** 발이 한 번 내려왔다 올라가고 점 일곱이 퍼진다. 0.45초이고, 그동안에도 다시 누를 수 있다 */
function TodoStampPawPress({ color, sizePt, onFinish }: TodoStampPawPressProps) {
  const progress = useSharedValue(0);
  const pawStyle = useAnimatedStyle(() => getPawStyle(progress));
  const dotsStyle = useAnimatedStyle(() => getDotsStyle(progress));
  const pawSize = sizePt * PAW_SIZE_RATIO;
  const reach = sizePt * DOT_REACH_RATIO;

  useEffect(() => {
    progress.set(
      withTiming(1, { duration: PAW_PRESS_MS, easing: Easing.linear }, (isFinished) => {
        if (isFinished) {
          scheduleOnRN(onFinish);
        }
      }),
    );

    return () => cancelAnimation(progress);
  }, [onFinish, progress]);

  return (
    <Box pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, dotsStyle]}>
        {range(DOT_COUNT).map((index) => {
          const angle = (index / DOT_COUNT) * Math.PI * 2;
          return (
            <Box
              key={index}
              className="absolute rounded-full"
              style={{
                left: sizePt / 2 + Math.cos(angle) * reach - DOT_SIZE_PT / 2,
                top: sizePt / 2 + Math.sin(angle) * reach - DOT_SIZE_PT / 2,
                width: DOT_SIZE_PT,
                height: DOT_SIZE_PT,
                backgroundColor: color,
              }}
            />
          );
        })}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.paw, pawStyle]}>
        <PawIcon width={pawSize} height={pawSize} color={color} />
      </Animated.View>
    </Box>
  );
}
TodoStamp.PawPress = TodoStampPawPress;

const styles = StyleSheet.create({ paw: { alignItems: 'center', justifyContent: 'center' } });

function getPawStyle(progress: SharedValue<number>) {
  'worklet';
  const time = progress.get();
  const lift = interpolate(time, [0, PAW_TOUCH.landing, PAW_TOUCH.lifting, 1], [1, 0, 0, 1]);

  return {
    opacity: interpolate(time, [0, PAW_TOUCH.landing / 2, PAW_TOUCH.lifting, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: lift * LIFTED_PAW.x },
      { translateY: lift * LIFTED_PAW.y },
      { rotate: `${lift * LIFTED_PAW.rotateDeg}deg` },
      { scale: 1 + lift * (LIFTED_PAW.scale - 1) },
    ],
  };
}

function getDotsStyle(progress: SharedValue<number>) {
  'worklet';
  const spread = interpolate(progress.get(), [PAW_TOUCH.landing, 1], [0, 1], Extrapolation.CLAMP);

  return {
    opacity: spread === 0 ? 0 : 1 - spread * spread,
    transform: [{ scale: DOT_START_SCALE + spread * (1 - DOT_START_SCALE) }],
  };
}
