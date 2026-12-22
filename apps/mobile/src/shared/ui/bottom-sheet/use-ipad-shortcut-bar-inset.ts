import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { IS_IPAD } from '@src/shared/infra/device/device-info';
import { useEffect, useEffectEvent, useState } from 'react';
import { Keyboard } from 'react-native';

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
  const [isShown, setIsShown] = useState(false);

  const updateShown = useEffectEvent((keyboardTop: number) => {
    const visibleHeight = windowHeight - keyboardTop;
    setIsShown(0 < visibleHeight && visibleHeight < SHORTCUT_BAR_MAX_HEIGHT);
  });

  useEffect(() => {
    if (!IS_IPAD) {
      return;
    }
    // 키보드 시트는 keyboard-controller를 꺼 두고, 막대 높이를 알려 주는 것은 RN 이벤트뿐이다
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', ({ endCoordinates }) =>
      updateShown(endCoordinates.screenY),
    );
    return () => subscription.remove();
  }, []);

  return isShown ? SHORTCUT_BAR_OVERLAP : 0;
}
