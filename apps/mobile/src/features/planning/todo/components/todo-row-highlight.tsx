import { ANIMATION } from '@src/shared/constants/animation';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** 방금 생기거나 바뀐 할 일 줄에 스며드는 빛. 체크박스가 가장자리에 붙어 있어 양 끝을 옅게 풀어 상자로 보이지 않게 한다 */
export function TodoRowHighlight() {
  const gradientId = useId();
  const color = useResolvedColor('text-accent');

  return (
    <Animated.View
      entering={FadeIn.duration(ANIMATION.durationMs.slow).easing(Easing.out(Easing.cubic))}
      exiting={FadeOut.duration(ANIMATION.durationMs.emphasis).easing(Easing.inOut(Easing.quad))}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="todo-row-highlight"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor={color} stopOpacity={0} />
            <Stop offset={0.2} stopColor={color} stopOpacity={0.14} />
            <Stop offset={0.5} stopColor={color} stopOpacity={0.1} />
            <Stop offset={1} stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}
