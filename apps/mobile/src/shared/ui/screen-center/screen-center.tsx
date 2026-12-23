import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ScreenCenterProps {
  children: ReactNode;
}

/** 화면 바닥까지 닿는 칸에서 탭 막대·홈 인디케이터·키보드에 가린 만큼을 빼고 보이는 영역의 가운데에 안내를 둔다 */
export function ScreenCenter({ children }: ScreenCenterProps) {
  // 탭 화면의 아래 안전 영역에는 떠 있는 탭 막대가 들어 있다
  const { bottom } = useSafeAreaInsets();
  const { height: keyboardOffset } = useReanimatedKeyboardAnimation();
  const coveredStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(bottom, -keyboardOffset.get()),
  }));

  return <Animated.View style={[styles.center, coveredStyle]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  // `Result`는 칸을 채우며 스스로 가운데에 놓인다
  center: { flex: 1, paddingHorizontal: 24 },
});
