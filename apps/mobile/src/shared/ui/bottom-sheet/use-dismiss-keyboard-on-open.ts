import { useEffect } from 'react';
import { Keyboard } from 'react-native';

/** 다른 화면이나 시트 위에 뜨는 시트가 쓴다. 떠 있던 키보드는 아래 입력의 것이라 열릴 때 내린다 */
export function useDismissKeyboardOnOpen(isOpen: boolean) {
  useEffect(() => {
    if (isOpen) {
      // 키보드 시트가 열린 동안은 keyboard-controller를 꺼 두어(setEnabled) 그 키보드 상태를 믿을 수 없다. 시트 부품은 RN으로 내린다
      Keyboard.dismiss();
    }
  }, [isOpen]);
}
