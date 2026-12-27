import { useWindowBottomGap } from '@src/shared/hooks/use-window-bottom-gap';
import { Box } from '@src/shared/ui';
import { createContext, type PropsWithChildren, use } from 'react';

const KeyboardBottomGapContext = createContext(0);

/** `KeyboardStickyView`/`KeyboardChatScrollView`는 키보드 높이 전체만큼 움직여, 화면 끝까지 닿지 않는 pane은 이 거리를 빼야 과하게 뜨지 않는다 */
export function KeyboardBottomGapProvider({ children }: PropsWithChildren) {
  const { ref, gap, onLayout } = useWindowBottomGap();

  return (
    <Box ref={ref} flex={1} onLayout={onLayout}>
      <KeyboardBottomGapContext value={gap}>{children}</KeyboardBottomGapContext>
    </Box>
  );
}

export function useKeyboardBottomGap(): number {
  return use(KeyboardBottomGapContext);
}
