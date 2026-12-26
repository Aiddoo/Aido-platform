import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { Box, Text } from '@src/shared/ui';
import type { TextStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  LayoutAnimationConfig,
  ReduceMotion,
} from 'react-native-reanimated';

/** 굴러가거나, 겹쳐 바뀌거나, 바로 바뀐다 */
const CHANGING = {
  full: {
    entering: FadeInDown.duration(ANIMATION.durationMs.slow).reduceMotion(ReduceMotion.System),
    exiting: FadeOutUp.duration(ANIMATION.durationMs.slow).reduceMotion(ReduceMotion.System),
  },
  light: {
    entering: FadeIn.duration(ANIMATION.durationMs.fast).reduceMotion(ReduceMotion.System),
    exiting: FadeOut.duration(ANIMATION.durationMs.fast).reduceMotion(ReduceMotion.System),
  },
  still: { entering: undefined, exiting: undefined },
} as const satisfies Record<EffectLevel, object>;

interface AnimatedCountProps {
  /** 보이는 수. 상한을 넘으면 "999+"처럼 줄여 적은 말이다 */
  value: string;
  style: Pick<TextStyle, 'fontSize' | 'lineHeight'>;
}

/** 주황 머리 위의 큰 수. 처음에는 그대로 보이고 바뀔 때만 움직인다 */
export function AnimatedCount({ value, style }: AnimatedCountProps) {
  const effectLevel = useEffectLevel();

  return (
    <LayoutAnimationConfig skipEntering>
      <Box className="overflow-hidden">
        <Animated.View key={value} {...CHANGING[effectLevel]}>
          <Text
            color="onSky"
            weight="bold"
            numberOfLines={1}
            className="tabular-nums"
            style={style}
          >
            {value}
          </Text>
        </Animated.View>
      </Box>
    </LayoutAnimationConfig>
  );
}
