import { useDeviceTraits } from '@src/bootstrap/providers/di-context';
import { useKeyboardBottomGap } from '@src/shared/providers/keyboard-bottom-gap-provider';
import { useIsFocused } from 'expo-router';
import type { ComponentProps, Ref } from 'react';
import { KeyboardChatScrollView } from 'react-native-keyboard-controller';
import type Reanimated from 'react-native-reanimated';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { useTodoCommentReveal } from '../hooks/use-todo-comment-reveal';

interface TodoCommentScrollViewProps extends Omit<
  ComponentProps<typeof KeyboardChatScrollView>,
  | 'ref'
  | 'automaticallyAdjustContentInsets'
  | 'contentInsetAdjustmentBehavior'
  | 'keyboardDismissMode'
  | 'keyboardShouldPersistTaps'
  | 'freeze'
  | 'extraContentPadding'
  | 'blankSpace'
> {
  ref?: Ref<Reanimated.ScrollView>;
}

/** 댓글 목록과 받기 전·실패 화면이 함께 쓰는 스크롤. 키보드를 따라 올라가고 작성기가 커진 만큼 끝을 더 올린다 */
export function TodoCommentScrollView({
  keyboardLiftBehavior = 'whenAtEnd',
  onLayout,
  onContentSizeChange,
  ...props
}: TodoCommentScrollViewProps) {
  const keyboardBottomGap = useKeyboardBottomGap();
  const { hasKeyboardInsetAnimation } = useDeviceTraits();
  const { extraContentPadding } = useTodoCommentReveal();
  // 대화를 push한 동안 아래에 남은 개요가 위 화면의 키보드에 반응하면 돌아왔을 때 스크롤 위치가 밀린다.
  const isScreenFocused = useIsFocused();
  const viewportHeight = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  // 내용이 짧으면 아래 빈자리가 키보드를 받아 내, 첫 댓글을 쓸 때 할 일이 화면 밖으로 밀리지 않는다.
  const blankSpace = useDerivedValue(() => Math.max(0, viewportHeight.get() - contentHeight.get()));

  return (
    <KeyboardChatScrollView
      {...props}
      onLayout={(event) => {
        viewportHeight.set(event.nativeEvent.layout.height);
        onLayout?.(event);
      }}
      onContentSizeChange={(width, height) => {
        contentHeight.set(height);
        onContentSizeChange?.(width, height);
      }}
      blankSpace={blankSpace}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      keyboardDismissMode={getKeyboardDismissMode(hasKeyboardInsetAnimation)}
      keyboardShouldPersistTaps="handled"
      keyboardLiftBehavior={keyboardLiftBehavior}
      offset={keyboardBottomGap}
      extraContentPadding={extraContentPadding}
      freeze={!isScreenFocused}
    />
  );
}

/** iOS는 목록을 끄는 손가락을 키보드가 따라 내려간다. Android는 제스처 영역이 맡고, 인셋 애니메이션이 없는 기기는 끌기 시작하면 닫는다 */
function getKeyboardDismissMode(
  hasKeyboardInsetAnimation: boolean,
): 'interactive' | 'on-drag' | 'none' {
  if (process.env.EXPO_OS === 'ios') {
    return 'interactive';
  }

  return hasKeyboardInsetAnimation ? 'none' : 'on-drag';
}
