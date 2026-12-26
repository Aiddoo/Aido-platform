import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useThemeColor } from 'heroui-native';

import { SHEET_MAX_WIDTH, SHEET_RADIUS } from './bottom-sheet.constants';

/** 손잡이 크기는 옛 시트(36×4)와 같다 */
const GRABBER_WIDTH = 36;
const GRABBER_HEIGHT = 4;

interface SheetSurface {
  backgroundColor: string;
  backgroundStyle: { backgroundColor: string };
  dimColor: string;
  dimOpacity: number;
  cornerRadius: number;
  maxContentWidth: number;
  grabberOptions: {
    color: string;
    width: number;
    height: number;
    adaptive: boolean;
  };
}

export function useSheetSurface(): SheetSurface {
  const [backgroundColor, dimColor] = useThemeColor(['overlay', 'backdrop']);
  const grabberColor = useResolvedColor('text-track');

  return {
    backgroundColor,
    // iOS 26.1+는 backgroundColor를 Liquid Glass 위 색 효과로만 칠해 면 색이 달라진다. TrueSheet 문서대로 정확한 색은 backgroundStyle로 깐다
    backgroundStyle: { backgroundColor },
    dimColor,
    // 진하기는 `backdrop` 토큰의 투명도가 정한다. 네이티브가 이 값을 곱한다
    dimOpacity: 1,
    cornerRadius: SHEET_RADIUS,
    maxContentWidth: SHEET_MAX_WIDTH,
    // adaptive는 iOS vibrancy·Android 40% 섞기로 손잡이 색을 바꾼다
    grabberOptions: {
      color: grabberColor,
      width: GRABBER_WIDTH,
      height: GRABBER_HEIGHT,
      adaptive: false,
    },
  };
}
