import { type ComponentRef, type RefObject, useEffect } from 'react';
import { AccessibilityInfo, type View } from 'react-native';

/** 새로 생긴 요소로 스크린리더 초점을 옮긴다. 스크린리더가 꺼져 있으면 아무 일도 없다 */
export function useAccessibilityFocus(
  ref: RefObject<ComponentRef<typeof View> | null>,
  shouldFocus: boolean,
) {
  useEffect(() => {
    if (shouldFocus && ref.current != null) {
      AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
    }
  }, [ref, shouldFocus]);
}
