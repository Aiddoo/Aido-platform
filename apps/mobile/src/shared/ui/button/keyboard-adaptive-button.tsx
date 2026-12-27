import { useWindowBottomGap } from '@src/shared/hooks/use-window-bottom-gap';
import { use } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { KeyboardStickyView, useKeyboardHandler } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardFooterHeightContext } from '../form-step-layout/keyboard-footer-height';
import { ReadableContent } from '../readable-content/readable-content';
import { getActionBarPadding, getKeyboardBarPadding } from './action-bar-padding';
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
  const { width: windowWidth } = useWindowDimensions();
  const reportFooterHeight = use(KeyboardFooterHeightContext);
  const { ref, gap, onLayout } = useWindowBottomGap();
  const isKeyboardOpen = useSharedValue(false);

  useKeyboardHandler({
    onStart: (event) => {
      'worklet';
      isKeyboardOpen.set(event.height > 0);
    },
  });

  const restingPadding = getActionBarPadding(insets);
  const keyboardPadding = getKeyboardBarPadding(insets, windowWidth);

  const containerStyle = useAnimatedStyle(() => {
    const padding = isKeyboardOpen.get() ? keyboardPadding : restingPadding;

    return {
      paddingLeft: withTiming(padding.paddingLeft, { duration: ANIMATION_DURATION_MS }),
      paddingRight: withTiming(padding.paddingRight, { duration: ANIMATION_DURATION_MS }),
      paddingBottom: withTiming(padding.paddingBottom, { duration: ANIMATION_DURATION_MS }),
    };
  });

  const buttonStyle = useAnimatedStyle(() => ({
    borderRadius: withTiming(isKeyboardOpen.get() ? 0 : BUTTON_RADIUS, {
      duration: ANIMATION_DURATION_MS,
    }),
  }));

  return (
    // 키보드를 따라 움직이지 않는 바깥에서 재야 Android 탭 막대만큼 더 떠오르지 않는다
    <View ref={ref} onLayout={onLayout}>
      <KeyboardStickyView offset={{ closed: 0, opened: gap }} enabled={isSticky}>
        <Animated.View style={containerStyle}>
          <ReadableContent>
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
          </ReadableContent>
        </Animated.View>
      </KeyboardStickyView>
    </View>
  );
}
