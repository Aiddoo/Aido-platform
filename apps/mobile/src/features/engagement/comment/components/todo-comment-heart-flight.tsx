import { useRebuiltPath } from '@src/shared/hooks/use-rebuilt-path';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { Box } from '@src/shared/ui';
import { useEffect, useEffectEvent } from 'react';
import { StyleSheet } from 'react-native';
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, DashPathEffect, Group, Path } from 'react-native-skia';
import { scheduleOnRN } from 'react-native-worklets';

import {
  useActiveHeartFlight,
  useTodoCommentHeartFlight,
} from '../hooks/use-todo-comment-heart-flight';
import {
  getHeartFlightDurationMs,
  getHeartPaint,
  getHeartPose,
  getHeartTail,
  HEART_CENTER,
  HEART_PATH,
  HEART_WINDING_PATH,
  type HeartFlight,
} from '../utils/todo-comment-heart-flight.geometry';

/** 24×24 칸 안에서 하트에 쓰는 굵기 */
const STROKE = { halo: 4.4, outline: 2.2, winding: 1.1, twist: 1 } as const;
const TAIL_WIDTH = 3;
/** 꼬인 실처럼 보이는 밝은 점선 */
const TWIST_DASH = [0.9, 1.5];

/** 댓글을 두 번 누른 자리에서 하트 단추로 날아가는 하트. 날지 않는 동안에는 캔버스도 없다 */
export function TodoCommentHeartFlight() {
  const active = useActiveHeartFlight();
  const { stageRef, land } = useTodoCommentHeartFlight();

  return (
    <Box
      ref={stageRef}
      collapsable={false}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {active != null && (
        <HeartCanvas
          key={active.id}
          flight={active.flight}
          onFinish={() => {
            active.onLand();
            land();
          }}
        />
      )}
    </Box>
  );
}

interface HeartCanvasProps {
  flight: HeartFlight;
  onFinish: () => void;
}

function HeartCanvas({ flight, onFinish }: HeartCanvasProps) {
  const yarnColor = useResolvedColor('text-danger');
  const strandColor = useResolvedColor('text-overlay');
  const timeMs = useHeartClock(getHeartFlightDurationMs(flight.road), onFinish);
  const { transform, outline, fill, winding, opacity, tail } = useHeartMotion(flight, timeMs);
  const { x: left, y: top, width, height } = flight.frame;

  return (
    <Box
      className="absolute"
      style={{ left, top, width, height }}
      testID="todo-comment-heart-flight"
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Group opacity={opacity}>
          <Path
            path={tail}
            style="stroke"
            strokeWidth={TAIL_WIDTH}
            strokeCap="round"
            strokeJoin="round"
            color={yarnColor}
            opacity={0.55}
          />
          <Group transform={transform}>
            <Path
              path={HEART_PATH}
              style="stroke"
              strokeWidth={STROKE.halo}
              strokeJoin="round"
              color={strandColor}
              opacity={fill}
            />
            <Path path={HEART_PATH} color={yarnColor} opacity={fill} />
            <Group clip={HEART_PATH}>
              <Path
                path={HEART_WINDING_PATH}
                style="stroke"
                strokeWidth={STROKE.winding}
                strokeCap="round"
                color={strandColor}
                opacity={0.55}
                end={winding}
              />
            </Group>
            <Path
              path={HEART_PATH}
              style="stroke"
              strokeWidth={STROKE.outline}
              strokeCap="round"
              strokeJoin="round"
              color={yarnColor}
              end={outline}
            />
            <Path
              path={HEART_PATH}
              style="stroke"
              strokeWidth={STROKE.twist}
              color={strandColor}
              opacity={0.4}
              end={outline}
            >
              <DashPathEffect intervals={TWIST_DASH} />
            </Path>
          </Group>
        </Group>
      </Canvas>
    </Box>
  );
}

/** 하트의 모든 움직임이 따르는 시계 하나. JS에는 끝났다는 신호만 한 번 보낸다 */
function useHeartClock(durationMs: number, onFinish: () => void): SharedValue<number> {
  const timeMs = useSharedValue(0);
  const finish = useEffectEvent(onFinish);

  useEffect(() => {
    // 부르는 쪽이 다시 그려져 함수가 바뀌어도 하트가 처음부터 다시 날지 않는다
    const handleFinish = () => finish();
    timeMs.set(
      withTiming(durationMs, { duration: durationMs, easing: Easing.linear }, (isFinished) => {
        if (isFinished) {
          scheduleOnRN(handleFinish);
        }
      }),
    );

    return () => cancelAnimation(timeMs);
  }, [durationMs, timeMs]);

  return timeMs;
}

function useHeartMotion(flight: HeartFlight, timeMs: SharedValue<number>) {
  const paint = useDerivedValue(() => getHeartPaint(flight, timeMs.get()));
  const transform = useDerivedValue(() => {
    const { x, y, rotateRadians, scale } = getHeartPose(flight, timeMs.get());
    return [
      { translateX: x },
      { translateY: y },
      { rotate: rotateRadians },
      { scale },
      { translateX: -HEART_CENTER.x },
      { translateY: -HEART_CENTER.y },
    ];
  });
  const tail = useRebuiltPath(
    () => {
      'worklet';
      return getHeartTail(flight, timeMs.get());
    },
    (builder, points) => {
      'worklet';
      // for 줄에서 바로 풀면 React Compiler가 이 파일을 건너뛴다
      for (const entry of points.entries()) {
        const [index, { x, y }] = entry;
        if (index === 0) {
          builder.moveTo(x, y);
        } else {
          builder.lineTo(x, y);
        }
      }
    },
  );

  return {
    transform,
    tail,
    outline: useDerivedValue(() => paint.get().outline),
    fill: useDerivedValue(() => paint.get().fill),
    winding: useDerivedValue(() => paint.get().winding),
    opacity: useDerivedValue(() => paint.get().opacity),
  };
}
