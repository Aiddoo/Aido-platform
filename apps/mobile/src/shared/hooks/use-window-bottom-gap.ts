import { getDistanceToWindowBottom } from '@src/shared/utils/get-distance-to-window-bottom';
import { type ComponentRef, type RefObject, useRef, useState } from 'react';
import type { View } from 'react-native';

import { useAppWindow } from './use-app-window';

interface WindowBottomGap {
  readonly ref: RefObject<ComponentRef<typeof View> | null>;
  readonly gap: number;
  readonly onLayout: () => void;
}

/** 뷰 아래 끝에서 창 아래 끝까지의 거리. Android 탭 막대처럼 뷰와 키보드 사이에 낀 높이다 */
export function useWindowBottomGap(): WindowBottomGap {
  const { height: windowHeight } = useAppWindow();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [gap, setGap] = useState(0);

  const onLayout = () => {
    ref.current?.measureInWindow((_x, top, _width, height) => {
      setGap(getDistanceToWindowBottom(windowHeight, { top, height }));
    });
  };

  return { ref, gap, onLayout };
}
