import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { type ReactNode, useEffect, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Box } from '../box/box';

/** 높이를 바꾸면 아래 줄을 모두 다시 놓는다. 메모리가 적은 기기와 동작 줄이기에서는 한 번에 바꾼다 */
const REVEAL_DURATION_MS = {
  full: ANIMATION.durationMs.normal,
  light: 0,
  still: 0,
} as const satisfies Record<EffectLevel, number>;

export interface HeightRevealProps {
  /** 처음부터 열려 있으면 움직임 없이 그대로 그린다 */
  isOpen: boolean;
  children: ReactNode;
}

/** 내용의 높이만큼 부드럽게 자리를 내고 거둔다. 다 접힌 내용은 그리지 않는다 */
export function HeightReveal({ isOpen, children }: HeightRevealProps) {
  const effectLevel = useEffectLevel();
  const durationMs = REVEAL_DURATION_MS[effectLevel];
  // 접히는 동안은 내용을 그려 두어 아래가 한 번에 뛰지 않게 한다
  const [isMounted, setIsMounted] = useState(isOpen);
  const contentHeight = useSharedValue(0);
  const progress = useSharedValue(isOpen ? 1 : 0);

  if (isOpen && !isMounted) {
    setIsMounted(true);
  }

  useEffect(() => {
    if (isOpen) {
      progress.set(withTiming(1, { duration: durationMs }));
    } else {
      progress.set(
        withTiming(0, { duration: durationMs }, (isFinished) => {
          if (isFinished) {
            scheduleOnRN(setIsMounted, false);
          }
        }),
      );
    }

    return () => cancelAnimation(progress);
  }, [durationMs, isOpen, progress]);

  // Reanimated는 빠진 키를 되돌리지 않아 두 모양에 같은 키를 적는다. 다 열린 뒤에는 자르지 않아야 안에서 집어 든 줄이 잘리지 않는다
  const animatedStyle = useAnimatedStyle(() =>
    progress.get() === 1
      ? { height: 'auto', opacity: 1, overflow: 'visible' }
      : {
          height: contentHeight.get() * progress.get(),
          opacity: progress.get(),
          overflow: 'hidden',
        },
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    contentHeight.set(event.nativeEvent.layout.height);
  };

  if (!isMounted) {
    return null;
  }

  return (
    <Animated.View style={animatedStyle}>
      <Box onLayout={handleLayout}>{children}</Box>
    </Animated.View>
  );
}
