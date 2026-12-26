import {
  getFirstLineInset,
  SUB_TODO_INDENT_PT,
  SUB_TODO_THREAD,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_SIZE_PT,
} from './todo-row.geometry';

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

describe('getFirstLineInset', () => {
  it.each([
    { name: '첫 줄이 도장 가운데에 오게 남은 높이를 반으로 나눈다', lineHeight: 24, expected: 11 },
    { name: '큰 글자가 첫 줄 높이를 넘으면 여백이 없다', lineHeight: 60, expected: 0 },
  ])('$name', ({ lineHeight, expected }) => {
    // When
    const inset = getFirstLineInset(46, lineHeight);

    // Then
    expect(inset).toBe(expected);
  });
});
