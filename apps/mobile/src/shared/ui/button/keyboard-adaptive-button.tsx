import { use } from 'react';
import { KeyboardStickyView, useKeyboardHandler } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFooterHeightContext } from '../form-step-layout/keyboard-footer-height';
import { getActionBarPadding } from './action-bar-padding';
import { Button } from './button';
import type { ButtonProps } from './button.types';

const ANIMATION_DURATION_MS = 200;
/** 키보드가 닫혔을 때의 모서리. `rounded-field`와 같다 */
const BUTTON_RADIUS = 14;

/** 모양(높이·둥근 모서리·여백)은 키보드에 맞춰 이 부품이 정한다 */
interface KeyboardAdaptiveButtonProps extends Omit<ButtonProps, 'className' | 'size' | 'style'> {
  /** false면 키보드가 올라와도 제자리에 둔다 */
  isSticky?: boolean;
}

export function KeyboardAdaptiveButton({
  children,
  isSticky = true,
  ...buttonProps
}: KeyboardAdaptiveButtonProps) {
  const insets = useSafeAreaInsets();
  const reportFooterHeight = use(KeyboardFooterHeightContext);
  const isKeyboardOpen = useSharedValue(false);

  useKeyboardHandler({
    onStart: (event) => {
      'worklet';
      isKeyboardOpen.set(event.height > 0);
    },
  });

  const restingPadding = getActionBarPadding(insets);

  // 키보드에 붙으면 면이 창 끝까지 간다. 옆 안전 영역만큼 비우면 iPhone Duo에서 버튼이 중간에 잘려 보인다
  const containerStyle = useAnimatedStyle(() => ({
    paddingLeft: withTiming(isKeyboardOpen.get() ? 0 : restingPadding.paddingLeft, {
      duration: ANIMATION_DURATION_MS,
    }),
    paddingRight: withTiming(isKeyboardOpen.get() ? 0 : restingPadding.paddingRight, {
      duration: ANIMATION_DURATION_MS,
    }),
    paddingBottom: withTiming(isKeyboardOpen.get() ? 0 : restingPadding.paddingBottom, {
      duration: ANIMATION_DURATION_MS,
    }),
  }));

  const buttonStyle = useAnimatedStyle(() => ({
    borderRadius: withTiming(isKeyboardOpen.get() ? 0 : BUTTON_RADIUS, {
      duration: ANIMATION_DURATION_MS,
    }),
  }));

  return (
    <KeyboardStickyView enabled={isSticky}>
      <Animated.View style={containerStyle}>
        {/* 키보드가 열리면 바깥 여백이 0이 되어 버튼 높이만 키보드 위를 덮는다. 바깥 여백은 애니메이션 중 매 프레임 바뀌므로 버튼만 잰다 */}
        <Animated.View
          style={buttonStyle}
          className="overflow-hidden"
          onLayout={(event) => reportFooterHeight?.(event.nativeEvent.layout.height)}
        >
          <Button {...buttonProps} className="rounded-none">
            {children}
          </Button>
        </Animated.View>
      </Animated.View>
    </KeyboardStickyView>
  );
}
