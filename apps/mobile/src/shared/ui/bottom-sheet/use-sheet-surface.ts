import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { IS_IPHONE } from '@src/shared/infra/device/device-info';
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
  maxContentWidth: number | undefined;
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
    // 폭을 주면 iOS가 펼친 iPhone Duo의 시트를 아래에서 떼어 띄운다. TrueSheet(4.2.3)는 iPhone 시트가 늘 아래에 붙어 있다고
    // 보고 키보드·홈 바 높이를 셈해, 시트가 키보드에 가려진다
    maxContentWidth: IS_IPHONE ? undefined : SHEET_MAX_WIDTH,
    // adaptive는 iOS vibrancy·Android 40% 섞기로 손잡이 색을 바꾼다
    grabberOptions: {
      color: grabberColor,
      width: GRABBER_WIDTH,
      height: GRABBER_HEIGHT,
      adaptive: false,
    },
  };
}
