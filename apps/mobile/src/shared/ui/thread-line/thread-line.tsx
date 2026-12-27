import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { getThreadPath, THREAD } from './get-thread-path';

/** 색이 배어드는 시간 */
const DYE_DURATION_MS = {
  full: ANIMATION.durationMs.normal,
  light: ANIMATION.durationMs.normal,
  still: 0,
} as const satisfies Record<EffectLevel, number>;

const DECORATION = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

interface ThreadLineTrunkProps {
  /** 실의 가운데. 부모 도장의 가운데와 같다 */
  x: number;
  /** 실이 시작하는 높이. 부모 도장의 아래 테두리다 */
  top: number;
  /** 물든 실의 색. 넘기지 않으면 회색 실만 그린다 */
  color?: string;
  /** 아래에 끝낸 줄이 하나라도 있는지 */
  isDone?: boolean;
}

/** 부모 줄에서 아래로 내려가는 실. 줄이 높아지면 함께 길어진다 */
function ThreadLineTrunk({ x, top, color, isDone = false }: ThreadLineTrunkProps) {
  const threadColor = useResolvedColor('text-thread');

  return (
    <View style={StyleSheet.absoluteFill} {...DECORATION}>
      <StraightThread x={x} top={top} color={threadColor} />
      {color != null && (
        <DyedThread isDyed={isDone}>
          <StraightThread x={x} top={top} color={color} />
        </DyedThread>
      )}
    </View>
  );
}

interface ThreadLineBranchProps {
  /** 부모에서 내려오는 실의 가운데 */
  x: number;
  /** 이 줄 도장의 왼쪽 테두리 */
  toX: number;
  /** 실이 닿는 높이. 글자가 커져도 그대로인 줄 높이의 가운데다 */
  y: number;
  /** 물든 실의 색. 넘기지 않으면 회색 실만 그린다 */
  color?: string;
  /** 이 줄을 끝냈는지 */
  isDone?: boolean;
  /** 아래에 줄이 더 있어 실이 이어 내려가는지 */
  hasMore: boolean;
  /** 더 아래에 끝낸 줄이 있어 지나가는 실도 물드는지 */
  hasDoneBelow?: boolean;
}

/** 딸린 줄 하나의 실 조각. 위 줄에서 내려온 실이 옆으로 굽어 이 줄에 닿는다 */
function ThreadLineBranch({
  x,
  toX,
  y,
  color,
  isDone = false,
  hasMore,
  hasDoneBelow = false,
}: ThreadLineBranchProps) {
  const threadColor = useResolvedColor('text-thread');

  return (
    <View style={StyleSheet.absoluteFill} {...DECORATION}>
      {hasMore && <StraightThread x={x} top={0} color={threadColor} />}
      <BentThread x={x} toX={toX} y={y} color={threadColor} />
      {color != null && (
        <>
          {hasMore && (
            <DyedThread isDyed={hasDoneBelow}>
              <StraightThread x={x} top={0} color={color} />
            </DyedThread>
          )}
          <DyedThread isDyed={isDone}>
            <BentThread x={x} toX={toX} y={y} color={color} />
          </DyedThread>
        </>
      )}
    </View>
  );
}

/** 딸린 줄을 부모와 잇는 실. 줄마다 자기 조각만 그리고 자리를 재지 않는다 */
export const ThreadLine = { Trunk: ThreadLineTrunk, Branch: ThreadLineBranch };

function StraightThread({ x, top, color }: { x: number; top: number; color: string }) {
  return (
    <View
      style={{
        position: 'absolute',
        top,
        bottom: 0,
        left: x - THREAD.width / 2,
        width: THREAD.width,
        backgroundColor: color,
      }}
    />
  );
}

function BentThread({
  x,
  toX,
  y,
  color,
}: Pick<ThreadLineBranchProps, 'x' | 'toX' | 'y'> & { color: string }) {
  const { left, width, height, d } = getThreadPath({ x, toX, y });

  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, left }}>
      <Path d={d} fill="none" stroke={color} strokeWidth={THREAD.width} />
    </Svg>
  );
}

/** 회색 실 위에 같은 모양의 색 실을 얹고 투명도만 바꾼다. 줄마다 shared value를 두지 않게 CSS 전환을 쓴다 */
function DyedThread({ isDyed, children }: { isDyed: boolean; children: ReactNode }) {
  const effectLevel = useEffectLevel();

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          opacity: isDyed ? 1 : 0,
          transitionProperty: 'opacity',
          transitionDuration: DYE_DURATION_MS[effectLevel],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
