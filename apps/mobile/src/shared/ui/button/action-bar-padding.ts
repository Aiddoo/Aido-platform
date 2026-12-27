import type { EdgeInsets } from 'react-native-safe-area-context';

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
