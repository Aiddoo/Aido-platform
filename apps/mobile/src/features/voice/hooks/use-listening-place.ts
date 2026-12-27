import { useAppLifecycle } from '@src/bootstrap/providers/di-context';
import { useFeedYearView } from '@src/features/planning/todo/hooks/use-feed-params';
import { useOverlayState } from '@src/shared/ui';
import { useIsFocused } from 'expo-router';
import { useKeyboardState } from 'react-native-keyboard-controller';

import type { ListeningPlace } from '../domains/quick-voice.model';

interface UseListeningPlaceOptions {
  /** 할 일 줄을 집어 옮기는 동안이다 */
  isRowHeld: boolean;
}

export interface ListeningPlaceReader {
  /** 자리를 떠나면 바뀐다. 듣는 중이면 끝낸다 */
  isHere: boolean;
  /** 다른 화면·시트·키보드·한 해 보기가 할 일 목록을 가렸다. 줄을 집어 든 것은 가린 것이 아니다 */
  isCovered: boolean;
  /** 앱이 앞에 있는지는 렌더를 기다리지 않고 물을 때 읽는다 */
  getPlace: () => ListeningPlace;
}

/** 내 할 일 화면이 지금 듣기에 맞는 자리인지. 들은 말을 그리는 쪽지는 자리를 떠난 것으로 보지 않는다 */
export function useListeningPlace({ isRowHeld }: UseListeningPlaceOptions): ListeningPlaceReader {
  const appLifecycle = useAppLifecycle();
  const isFocused = useIsFocused();
  const { hasActiveOverlay } = useOverlayState();
  const isKeyboardVisible = useKeyboardState((state) => state.isVisible);
  const [isYearView] = useFeedYearView();

  const isMyTodoList = !isYearView;
  const isListOnTop = isFocused && !hasActiveOverlay && !isKeyboardVisible;
  const isFrontmost = isListOnTop && !isRowHeld;

  return {
    isHere: isMyTodoList && isFrontmost,
    isCovered: !isMyTodoList || !isListOnTop,
    getPlace: () => ({
      isMyTodoList,
      isFrontmost,
      isAppInForeground: appLifecycle.getCurrentState() !== 'background',
    }),
  };
}
