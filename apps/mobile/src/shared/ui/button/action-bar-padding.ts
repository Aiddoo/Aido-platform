import type { EdgeInsets } from 'react-native-safe-area-context';

import { READABLE_CONTENT_MAX_WIDTH } from '../readable-content/readable-content';

const EDGE_PADDING = 16;
/** 안전 영역 안의 탭 막대·홈 표시줄에 버튼이 붙지 않게 띄운다 */
const SAFE_AREA_GAP = 8;

/** 화면 아래에 붙는 버튼의 여백. 키보드를 따라가는 버튼과 그렇지 않은 버튼이 같은 자리에 오게 한다 */
export function getActionBarPadding({ left, right, bottom }: EdgeInsets) {
  return {
    paddingLeft: left + EDGE_PADDING,
    paddingRight: right + EDGE_PADDING,
    paddingBottom: bottom > 0 ? bottom + SAFE_AREA_GAP : EDGE_PADDING,
  };
}

/** 키보드에 붙은 버튼의 여백. 좁은 창에서는 창 끝까지 채우고, 읽기 폭이 다 들어가는 넓은 창에서는 내용과 같은 자리에 둔다 */
export function getKeyboardBarPadding({ left, right }: EdgeInsets, windowWidth: number) {
  const fitsReadableWidth = READABLE_CONTENT_MAX_WIDTH <= windowWidth - left - right;

  return {
    paddingLeft: fitsReadableWidth ? left : 0,
    paddingRight: fitsReadableWidth ? right : 0,
    paddingBottom: 0,
  };
}
