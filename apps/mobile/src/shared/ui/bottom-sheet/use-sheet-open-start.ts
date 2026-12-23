import { useEffectEvent, useLayoutEffect, useState } from 'react';

/**
 * 앱을 켜고 처음 뜬 시트는 TrueSheet가 홈 바 높이를 알기 전에 footer를 그린다. 그 뒤 footer가 처음 다시 그려질 때
 * 홈 바 여백이 되살아나, 이미 올라온 키보드 위에서 footer가 떠 내용을 덮는다(4.2.2, `TrueSheetFooterViewShadowNode`).
 * 시트가 올라오기 시작할 때 footer를 한 번 다시 그린 다음 키보드를 올리게 한다
 */
export function useSheetOpenStart(onOpenStart: (() => void) | undefined) {
  const [openCount, setOpenCount] = useState(0);
  const notifyOpenStart = useEffectEvent(() => onOpenStart?.());

  useLayoutEffect(() => {
    if (openCount > 0) {
      notifyOpenStart();
    }
  }, [openCount]);

  return {
    /** 값이 바뀌어야 네이티브 footer가 다시 그려진다 */
    footerNativeID: `sheet-footer-${openCount}`,
    onWillPresent: () => setOpenCount((count) => count + 1),
  };
}
