import { identity } from 'es-toolkit';

import { findReorderInstruction } from './find-reorder-instruction';

describe('findReorderInstruction', () => {
  it('첫 칸에 옮긴 항목은 다음 항목 앞에 둔다', () => {
    // Given
    const reorderedItems = [{ id: 'c' }, { id: 'a' }, { id: 'b' }] as const;

    // When
    const result = findReorderInstruction({
      reorderedItems,
      from: 2,
      to: 0,
      getItemId: (item) => item.id,
    });

    // Then
    expect(result).toEqual({ movedId: 'c', targetId: 'a', position: 'before' });
  });

  it.each([0, false, ''])('값이 %p인 항목도 이동 대상과 기준이 될 수 있다', (value) => {
    // Given
    const reorderedItems = [1, value, 2] as const;

    // When
    const moved = findReorderInstruction({ reorderedItems, from: 0, to: 1, getItemId: identity });
    const after = findReorderInstruction({ reorderedItems, from: 0, to: 2, getItemId: identity });

    // Then
    expect(moved).toEqual({ movedId: value, targetId: 1, position: 'after' });
    expect(after).toEqual({ movedId: 2, targetId: value, position: 'after' });
  });

  it.each([
    [0, 0],
    [-1, 0],
    [0, -1],
    [2, 0],
    [0, 2],
    [0.5, 1],
    [0, 0.5],
    [Number.NaN, 1],
  ])('이동이 성립하지 않으면 지시를 만들지 않는다 (%p → %p)', (from, to) => {
    // Given
    const reorderedItems = ['a', 'b'];

    // When
    const result = findReorderInstruction({ reorderedItems, from, to, getItemId: identity });

    // Then
    expect(result).toBeNull();
  });
});
