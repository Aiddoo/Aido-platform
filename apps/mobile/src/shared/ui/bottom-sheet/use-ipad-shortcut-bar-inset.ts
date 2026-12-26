import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { IS_IPAD } from '@src/shared/infra/device/device-info';

import { useKeyboardTop } from './use-keyboard-top';

/** 화면에 붙는 iPad 키보드는 가장 낮아도 340pt 남짓이고, 하드웨어 키보드를 쓸 때의 입력 막대는 100pt가 안 된다 */
const SHORTCUT_BAR_MAX_HEIGHT = 250;
/** 떠 있는 시트의 아래 여백을 뺀, 막대가 시트를 덮는 높이 */
const SHORTCUT_BAR_OVERLAP = 36;

/**
 * 하드웨어 키보드를 연결한 iPad는 추천 단어 막대를 화면 아래에 길게 펼친다. TrueSheet는 이 막대를 구석의 작은 버튼으로 보고
 * 비키지 않아 footer가 가려지므로, 막대가 떠 있는 동안 footer 아래를 그만큼 비운다
 */
export function useIpadShortcutBarInset(): number {
  const { height: windowHeight } = useAppWindow();
  const keyboardTop = useKeyboardTop();

  if (!IS_IPAD || keyboardTop == null) {
    return 0;
  }
  const visibleHeight = windowHeight - keyboardTop;
  return 0 < visibleHeight && visibleHeight < SHORTCUT_BAR_MAX_HEIGHT ? SHORTCUT_BAR_OVERLAP : 0;
}
