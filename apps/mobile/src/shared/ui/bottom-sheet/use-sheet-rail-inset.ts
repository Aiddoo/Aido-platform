import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useState } from 'react';
import type { LayoutChangeEvent, ViewStyle } from 'react-native';
import { useReservedRegions } from 'react-native-reserved-regions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SHEET_CONTENT_PADDING } from './bottom-sheet.constants';
import { useKeyboardTop } from './use-keyboard-top';

interface SheetRailInset {
  bodyStyle: ViewStyle | null;
  onContentLayout: (event: LayoutChangeEvent) => void;
  onFooterLayout: (event: LayoutChangeEvent) => void;
}

/**
 * 접은 iPhone Duo는 상태 표시가 옆에 세로로 놓이고 iOS가 시트를 그 아래로 깐다. 시트가 그 높이까지 올라오면 머리글의 확인
 * 버튼이 가려지므로 본문을 레일만큼 들인다. 넓은 화면의 시트는 가운데에 떠 레일에 닿지 않는다
 */
export function useSheetRailInset(): SheetRailInset {
  const window = useAppWindow();
  const insets = useSafeAreaInsets();
  const reservedRegions = useReservedRegions();
  const keyboardTop = useKeyboardTop() ?? window.height;
  const [content, setContent] = useState({ width: 0, height: 0 });
  const [footerHeight, setFooterHeight] = useState(0);

  const sideGap = (window.width - content.width) / 2;
  // 키보드가 뜨면 시트가 그 위로 올라간다
  const sheetBottom = Math.min(keyboardTop, window.height - insets.bottom - sideGap);
  const sheetTop = sheetBottom - content.height - footerHeight;

  const statusBottom = Math.max(
    0,
    ...reservedRegions
      .filter(({ kind }) => kind === 'occlusion')
      .map(({ frame }) => frame.y + frame.height),
  );

  return {
    bodyStyle:
      content.height > 0 && sheetTop < statusBottom
        ? {
            paddingLeft: Math.max(SHEET_CONTENT_PADDING, insets.left - sideGap),
            paddingRight: Math.max(SHEET_CONTENT_PADDING, insets.right - sideGap),
          }
        : null,
    onContentLayout: ({ nativeEvent: { layout } }) => {
      if (layout.width !== content.width || layout.height !== content.height) {
        setContent({ width: layout.width, height: layout.height });
      }
    },
    onFooterLayout: ({ nativeEvent: { layout } }) => setFooterHeight(layout.height),
  };
}
