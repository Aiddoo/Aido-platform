import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';

/** 머리가 늘 있는 화면의 네이티브 헤더 높이. Android는 헤더를 배치하기 전에 0을 한 번 알려, 그대로 쓰면 화면이 위로 튀었다 내려온다 */
export function useShownHeaderHeight(): number {
  const headerHeight = useHeaderHeight();
  const [shownHeight, setShownHeight] = useState(headerHeight);

  if (0 < headerHeight && headerHeight !== shownHeight) {
    setShownHeight(headerHeight);
  }

  return 0 < headerHeight ? headerHeight : shownHeight;
}
