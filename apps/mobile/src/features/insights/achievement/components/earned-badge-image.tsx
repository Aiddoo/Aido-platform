import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { Box, Image } from '@src/shared/ui';
import { type ComponentProps, useEffect, useId } from 'react';
import type { ImageSourcePropType } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const SHINE_MS = 900;
const TILT_DEGREES = 18;
const PERSPECTIVE_PT = 600;
/** 와펜의 밧줄 테두리 안쪽 천. 빛은 이 원 안에서만 지나가 그림 밖으로 나가지 않는다 */
const CLOTH_RATIO = 0.78;
const SHINE_WIDTH_RATIO = 0.45;
const SHINE_OPACITY = 0.7;

interface EarnedBadgeImageProps extends Omit<
  ComponentProps<typeof Animated.View>,
  'children' | 'style'
> {
  source: ImageSourcePropType;
  size: number;
}

/** 받은 배지를 크게 보일 때 쓴다. 나타날 때 한 번 빛이 훑고 지나간다. 이름은 곁의 글자가 말해 그림은 읽지 않는다 */
export function EarnedBadgeImage({ source, size, ...props }: EarnedBadgeImageProps) {
  const effectLevel = useEffectLevel();
  const progress = useShineProgress(effectLevel);
  const tiltStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: PERSPECTIVE_PT },
      {
        rotateY:
          effectLevel === 'full'
            ? `${Math.sin(progress.get() * Math.PI * 2) * TILT_DEGREES}deg`
            : '0deg',
      },
    ],
  }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, tiltStyle]}
      {...props}
    >
      <Image source={source} style={{ width: size, height: size }} contentFit="contain" />
      {effectLevel !== 'still' && <Shine progress={progress} size={size * CLOTH_RATIO} />}
    </Animated.View>
  );
}

function useShineProgress(effectLevel: EffectLevel): SharedValue<number> {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (effectLevel !== 'still') {
      // 시트가 올라오는 동안 지나가 버리지 않게 조금 기다린다
      progress.set(
        withDelay(
          ANIMATION.delayMs.long,
          withTiming(1, { duration: SHINE_MS, easing: Easing.inOut(Easing.quad) }),
        ),
      );
    }

    return () => cancelAnimation(progress);
  }, [effectLevel, progress]);

  return progress;
}

function Shine({ progress, size }: { progress: SharedValue<number>; size: number }) {
  const gradientId = useId();
  const width = size * SHINE_WIDTH_RATIO;
  const shineStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.get(), [0, 1], [-width * 2, size + width]) },
      { rotate: '24deg' },
    ],
  }));

  return (
    <Box pointerEvents="none" className="absolute inset-0 items-center justify-center">
      <Box className="overflow-hidden rounded-full" style={{ width: size, height: size }}>
        <Animated.View style={[{ width, height: size * 1.5, top: -size / 4 }, shineStyle]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
                <Stop offset={0} stopColor="white" stopOpacity={0} />
                <Stop offset={0.5} stopColor="white" stopOpacity={SHINE_OPACITY} />
                <Stop offset={1} stopColor="white" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
          </Svg>
        </Animated.View>
      </Box>
    </Box>
  );
}
