import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { range } from 'es-toolkit';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useResolveClassNames } from 'uniwind';

import { fadeTo, springTo } from './steps-motion';

const DOT_SIZE = 10;
const DOT_SPACING = 20;
const BAR_PADDING = 20;
const BAR_HEIGHT = DOT_SIZE + BAR_PADDING;

interface StepsDotsProps extends Omit<ComponentProps<typeof View>, 'children'> {
  index: number;
  count: number;
}

function getBarWidth(position: number) {
  'worklet';
  return (position + 1) * DOT_SIZE + position * DOT_SPACING + BAR_PADDING;
}

/** 워크릿에서 색을 섞으려면 문자열 색이 필요해서 토큰 클래스를 색 값으로 풀어 둔다 */
function useBackgroundColor(className: string): string {
  const { backgroundColor } = useResolveClassNames(className);
  return typeof backgroundColor === 'string' ? backgroundColor : 'transparent';
}

interface StepsDotProps {
  dotIndex: number;
  index: number;
  passedColor: string;
  upcomingColor: string;
  isReducedMotion: boolean;
}

function StepsDot({ dotIndex, index, passedColor, upcomingColor, isReducedMotion }: StepsDotProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const color = index >= dotIndex ? passedColor : upcomingColor;
    return { backgroundColor: fadeTo(color, isReducedMotion) };
  });

  return <Animated.View style={[styles.dot, animatedStyle]} />;
}

export function StepsDots({ index, count, style, ...props }: StepsDotsProps) {
  const isReducedMotion = useIsReduceMotionEnabled();
  const passedColor = useBackgroundColor('bg-white dark:bg-gray-9');
  const upcomingColor = useBackgroundColor('bg-gray-4');
  const barColor = useBackgroundColor('bg-main');

  const barStyle = useAnimatedStyle(() => ({
    width: springTo(getBarWidth(index), isReducedMotion),
  }));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
      style={[styles.row, style]}
    >
      <Animated.View style={[styles.bar, { backgroundColor: barColor }, barStyle]} />
      {range(count).map((dotIndex) => (
        <StepsDot
          key={dotIndex}
          dotIndex={dotIndex}
          index={index}
          passedColor={passedColor}
          upcomingColor={upcomingColor}
          isReducedMotion={isReducedMotion}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: DOT_SPACING,
    height: BAR_HEIGHT,
    paddingHorizontal: BAR_PADDING / 2,
  },
  bar: {
    borderCurve: 'continuous',
    borderRadius: 100,
    height: BAR_HEIGHT,
    position: 'absolute',
  },
  dot: {
    borderCurve: 'continuous',
    borderRadius: DOT_SIZE / 2,
    height: DOT_SIZE,
    width: DOT_SIZE,
  },
});
