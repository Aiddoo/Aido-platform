import { createDateKey } from '@src/testing/date-key';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import { TodoDeletionPolicy } from './todo-deletion.model';

const TARGET = createParentTodo({
  id: 10,
  startDate: createDateKey('2026-03-15'),
  recurrenceGroupId: 'series-1',
});
const SINGLE = createParentTodo({ id: 1, recurrenceGroupId: null });
const EARLIER = createParentTodo({
  id: 9,
  startDate: createDateKey('2026-03-14'),
  recurrenceGroupId: 'series-1',
});
const LATER = createParentTodo({
  id: 11,
  startDate: createDateKey('2026-03-16'),
  recurrenceGroupId: 'series-1',
});
const LATER_COMPLETED = createParentTodo({
  id: 12,
  startDate: createDateKey('2026-03-17'),
  recurrenceGroupId: 'series-1',
  completed: true,
});
const OTHER_SERIES = createParentTodo({
  id: 20,
  startDate: createDateKey('2026-03-16'),
  recurrenceGroupId: 'series-2',
});
const ALL_TODOS = [SINGLE, EARLIER, TARGET, LATER, LATER_COMPLETED, OTHER_SERIES];

describe('TodoDeletionPolicy', () => {
  describe('withoutDeleted', () => {
    it.each([
      ['범위가 없으면 그 할 일만', undefined, [1, 9, 11, 12, 20]],
      ['이 회차만이면 그 회차만', 'THIS_ONLY' as const, [1, 9, 11, 12, 20]],
      ['이후 모두면 그날부터의 끝내지 않은 회차만', 'THIS_AND_FOLLOWING' as const, [1, 9, 12, 20]],
      ['모두면 끝낸 회차까지 같은 반복 전체를', 'ALL' as const, [1, 20]],
    ])('%s 뺀다', (_name, scope, remainingIds) => {
      // When
      const remaining = TodoDeletionPolicy.withoutDeleted([{ todo: TARGET, scope }], ALL_TODOS);

      // Then
      expect(remaining.map((todo) => todo.id)).toEqual(remainingIds);
    });

    it('반복이 아닌 할 일은 범위가 모두여도 묶음 없는 다른 할 일을 지우지 않는다', () => {
      // Given
      const otherSingle = createParentTodo({ id: 2, recurrenceGroupId: null });

      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [{ todo: SINGLE, scope: 'ALL' }],
        [SINGLE, otherSingle],
      );

      // Then
      expect(remaining).toEqual([otherSingle]);
    });

    it('이어서 지운 것은 어느 하나에라도 걸리면 뺀다', () => {
      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [{ todo: SINGLE }, { todo: OTHER_SERIES }],
        ALL_TODOS,
      );

      // Then
      expect(remaining.map((todo) => todo.id)).toEqual([9, 10, 11, 12]);
    });
  });
});
