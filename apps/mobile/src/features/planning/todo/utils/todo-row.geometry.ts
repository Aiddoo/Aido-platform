import { clamp } from 'es-toolkit';

/** 완료 도장의 한 변. md는 할 일, sm은 하위 할 일이다 */
export const TODO_STAMP_SIZE_PT = { md: 28, sm: 22 } as const;
/** 제목 첫 줄이 놓이는 높이. 도장·댓글·더 보기가 이 줄의 가운데에 맞고, 제목이 길어져도 바뀌지 않는다 */
export const TODO_FIRST_LINE_HEIGHT_PT = { md: 46, sm: 44 } as const;
/** 도장과 제목 사이 */
export const TODO_STAMP_GAP_PT = 12;
/** 하위 할 일은 부모 제목 아래에서 시작한다 */
export const SUB_TODO_INDENT_PT = TODO_STAMP_SIZE_PT.md + TODO_STAMP_GAP_PT;

/** 도장 테두리 선 안으로 들어가 겹치는 길이. 도장이 실 위에 그려져 틈도 겹친 선도 보이지 않는다 */
const THREAD_OVERLAP_PT = 2;

/** 부모 도장의 테두리에서 나와 하위 도장의 왼쪽 테두리에 닿는 실의 자리 */
export const SUB_TODO_THREAD = {
  x: TODO_STAMP_SIZE_PT.md / 2,
  top: (TODO_FIRST_LINE_HEIGHT_PT.md + TODO_STAMP_SIZE_PT.md) / 2 - THREAD_OVERLAP_PT,
  toX: SUB_TODO_INDENT_PT + THREAD_OVERLAP_PT,
  y: TODO_FIRST_LINE_HEIGHT_PT.sm / 2,
} as const;

/** 집은 줄이 비치지 않게 해 아래 줄의 글자와 겹쳐 보이지 않는다. 렌더마다 새로 만들면 목록이 줄을 모두 다시 그려 밖에 둔다 */
export const LIFTED_ROW_ANIMATIONS = { opacity: 1 } as const;

/** 제목 첫 줄이 첫 줄 높이의 가운데에 오게 하는 위 여백. 글자가 커지면 줄어든다 */
export function getFirstLineInset(rowHeight: number, lineHeight: number): number {
  return clamp((rowHeight - lineHeight) / 2, 0, rowHeight / 2);
}
