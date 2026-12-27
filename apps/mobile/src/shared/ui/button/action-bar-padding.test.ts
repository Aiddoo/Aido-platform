import { IPAD_SIDEBAR_WIDTH } from '@src/testing/window-layout.fixtures';

import { getKeyboardBarPadding } from './action-bar-padding';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

describe('getKeyboardBarPadding', () => {
  it.each([
    { name: '일반 폰', windowWidth: 402, left: 0, paddingLeft: 0 },
    { name: '옆 안전 영역이 있는 접은 iPhone Duo', windowWidth: 466, left: 84, paddingLeft: 0 },
    { name: '읽기 폭이 딱 들어가는 창', windowWidth: 564, left: 84, paddingLeft: 84 },
    { name: '읽기 폭에 1 모자란 창', windowWidth: 563, left: 84, paddingLeft: 0 },
    {
      name: '사이드바를 연 가로 iPad',
      windowWidth: 1210,
      left: IPAD_SIDEBAR_WIDTH,
      paddingLeft: IPAD_SIDEBAR_WIDTH,
    },
  ])('$name에서 왼쪽을 $paddingLeft만큼 비운다', ({ windowWidth, left, paddingLeft }) => {
    // When
    const padding = getKeyboardBarPadding({ ...NO_INSETS, left }, windowWidth);

    // Then
    expect(padding).toEqual({ paddingLeft, paddingRight: 0, paddingBottom: 0 });
  });
});
