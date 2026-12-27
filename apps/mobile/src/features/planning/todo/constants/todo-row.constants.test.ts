import {
  SUB_TODO_INDENT_PT,
  SUB_TODO_THREAD,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_SIZE_PT,
} from './todo-row.constants';

describe('SUB_TODO_THREAD', () => {
  it('부모 도장의 테두리에서 시작해 하위 도장의 왼쪽 테두리 가운데에 닿는다', () => {
    // Given
    const parentStampBottom = (TODO_FIRST_LINE_HEIGHT_PT.md + TODO_STAMP_SIZE_PT.md) / 2;

    // When
    const { x, top, toX, y } = SUB_TODO_THREAD;

    // Then
    expect(x).toBe(TODO_STAMP_SIZE_PT.md / 2);
    expect(top).toBeLessThan(parentStampBottom);
    expect(toX).toBeGreaterThan(SUB_TODO_INDENT_PT);
    expect(toX).toBeLessThan(SUB_TODO_INDENT_PT + TODO_STAMP_SIZE_PT.sm / 2);
    expect(y).toBe(TODO_FIRST_LINE_HEIGHT_PT.sm / 2);
  });
});
