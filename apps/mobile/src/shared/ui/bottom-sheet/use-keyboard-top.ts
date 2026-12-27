import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/**
 * 키보드가 멈출 자리의 위 끝(창 좌표). 키보드가 움직이기 시작할 때 알아 시트와 함께 맞춘다. 아직 뜬 적이 없으면 `null`이고
 * 내려가면 창 아래 끝이다. iOS만 알려 준다
 */
export function useKeyboardTop(): number | null {
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);

  useEffect(() => {
    // 키보드 시트는 keyboard-controller를 꺼 두므로 RN 이벤트로 듣는다
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', ({ endCoordinates }) =>
      setKeyboardTop(endCoordinates.screenY),
    );
    return () => subscription.remove();
  }, []);

  return keyboardTop;
}
