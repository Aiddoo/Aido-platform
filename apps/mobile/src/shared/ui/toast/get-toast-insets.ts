import type { EdgeInsets } from 'react-native-safe-area-context';

import { type AppWindow, getWindowSizeClass } from '../adaptive-pane/window-layout';

const TOAST_MAX_WIDTH = 400;

const EDGE_GAP = 12;

/** iPad·Mac의 위쪽 탭 막대. 시스템이 높이를 알려 주지 않아 safe area 아래 막대와 간격을 더한 값으로 둔다 */
const TOP_TAB_BAR_HEIGHT = 56;

/** 휴대폰 헤더 왼쪽 날씨 배지(`min-w-16`)와 오른쪽 알림 버튼이 차지하는 폭. 가장자리 16과 버튼 옆 8을 더한다 */
const HEADER_LEADING_WIDTH = 16 + 64 + 8;
const HEADER_TRAILING_WIDTH = 16 + 44 + 8;

/** 이보다 좁으면 설명이 여러 줄로 늘어난다. 320pt 휴대폰이 여기에 걸린다 */
const TOAST_MIN_WIDTH = 200;

/** 휴대폰 헤더 버튼 44에 간격 4를 더한 높이 */
const HEADER_HEIGHT = 44 + 4;

/** 접은 iPhone Duo의 오른쪽 세로 막대 */
const SIDE_RAIL_WIDTH = 64;

export interface ToastInsets {
  /** 없으면 HeroUI 기본값(iOS는 safe area, Android는 safe area + 12)을 쓴다 */
  top?: number;
  left: number;
  right: number;
}

interface ToastInsetsInput {
  window: AppWindow;
  safeArea: EdgeInsets;
  /** 넓은 창에서 탭 막대가 위에 놓이는 기기(iPad·Mac) */
  hasTopTabBar: boolean;
}

/**
 * HeroUI 토스트는 글이 짧아도 inset 안쪽 폭 전체가 누름을 받는다. 옆 버튼이 눌리도록 버튼이 없는 자리만 토스트에 준다.
 * 사이드바는 창 폭을 바꾸지 않아 펼쳐도 창 가운데에 뜬다
 */
export function getToastInsets({ window, safeArea, hasTopTabBar }: ToastInsetsInput): ToastInsets {
  // Mac은 칸을 한 열로 두지만 탭 막대는 창 폭대로 위에 놓인다
  const isWide = getWindowSizeClass({ ...window, isDesktop: false }) !== 'compact';
  // 상태 표시가 세로 막대로 옮겨 가면 iOS 위쪽 safe area가 0이라 토스트가 모서리에 붙는다
  const isStatusBarHidden = window.os === 'ios' && safeArea.top === 0;

  if (isWide) {
    const centeredGap = (window.width - TOAST_MAX_WIDTH) / 2;

    return {
      ...(hasTopTabBar && { top: safeArea.top + TOP_TAB_BAR_HEIGHT }),
      ...(!hasTopTabBar && isStatusBarHidden && { top: EDGE_GAP }),
      left: Math.max(centeredGap, safeArea.left + EDGE_GAP),
      right: Math.max(centeredGap, safeArea.right + EDGE_GAP),
    };
  }

  const left = safeArea.left + HEADER_LEADING_WIDTH;
  if (isStatusBarHidden) {
    return { top: EDGE_GAP, left, right: Math.max(safeArea.right, SIDE_RAIL_WIDTH) + EDGE_GAP };
  }

  const right = safeArea.right + HEADER_TRAILING_WIDTH;
  if (window.width - left - right < TOAST_MIN_WIDTH) {
    return {
      top: safeArea.top + HEADER_HEIGHT,
      left: safeArea.left + EDGE_GAP,
      right: safeArea.right + EDGE_GAP,
    };
  }

  return { left, right };
}
