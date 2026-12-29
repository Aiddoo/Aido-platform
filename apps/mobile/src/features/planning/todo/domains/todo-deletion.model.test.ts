import { createDateKey } from '@src/testing/date-key';

import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import { TodoDeletionPolicy, type TodoDeletionTarget } from './todo-deletion.model';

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
const MILK = createSubTodo({ id: 11 });
const BREAD = createSubTodo({ id: 12 });
const SHOPPING = createParentTodo({ id: 5, subTodos: [MILK, BREAD] });
const MILK_DELETION: TodoDeletionTarget = { kind: 'sub-todo', todo: SHOPPING, subTodo: MILK };
const ALL_TODOS = [SINGLE, EARLIER, TARGET, LATER, LATER_COMPLETED, OTHER_SERIES];

describe('TodoDeletionPolicy', () => {
  describe('withoutDeleted', () => {
    it('앞당긴 회차부터 지우면 원래 회차 날짜부터 뺀다', () => {
      // Given
      const moved = createParentTodo({
        id: 13,
        startDate: createDateKey('2026-03-13'),
        occurrenceDate: createDateKey('2026-03-16'),
        recurrenceGroupId: 'series-1',
      });

      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [{ kind: 'todo', todo: moved, scope: 'THIS_AND_FOLLOWING' }],
        [EARLIER, TARGET, moved, LATER],
      );

      // Then
      expect(remaining.map((todo) => todo.id)).toEqual([EARLIER.id, TARGET.id]);
    });

    it.each([
      ['범위가 없으면 그 할 일만', undefined, [1, 9, 11, 12, 20]],
      ['이 회차만이면 그 회차만', 'THIS_ONLY' as const, [1, 9, 11, 12, 20]],
      ['이후 모두면 그날부터의 끝내지 않은 회차만', 'THIS_AND_FOLLOWING' as const, [1, 9, 12, 20]],
      ['모두면 끝낸 회차까지 같은 반복 전체를', 'ALL' as const, [1, 20]],
    ])('%s 뺀다', (_name, scope, remainingIds) => {
      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [{ kind: 'todo', todo: TARGET, ...(scope != null && { scope }) }],
        ALL_TODOS,
      );

      // Then
      expect(remaining.map((todo) => todo.id)).toEqual(remainingIds);
    });

    it('반복이 아닌 할 일은 범위가 모두여도 묶음 없는 다른 할 일을 지우지 않는다', () => {
      // Given
      const otherSingle = createParentTodo({ id: 2, recurrenceGroupId: null });

      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [{ kind: 'todo', todo: SINGLE, scope: 'ALL' }],
        [SINGLE, otherSingle],
      );

      // Then
      expect(remaining).toEqual([otherSingle]);
    });

    it('이어서 지운 것은 어느 하나에라도 걸리면 뺀다', () => {
      // When
      const remaining = TodoDeletionPolicy.withoutDeleted(
        [
          { kind: 'todo', todo: SINGLE },
          { kind: 'todo', todo: OTHER_SERIES },
        ],
        ALL_TODOS,
      );

      // Then
      expect(remaining.map((todo) => todo.id)).toEqual([9, 10, 11, 12]);
    });

    it('하위 할 일은 그 할 일을 남기고 그 항목만 뺀다', () => {
      // Given
      const other = createParentTodo({ id: 2, subTodos: [createSubTodo({ id: 13 })] });

      // When
      const remaining = TodoDeletionPolicy.withoutDeleted([MILK_DELETION], [SHOPPING, other]);

      // Then
      expect(
        remaining.map(({ id, subTodos }) => [id, subTodos.map((subTodo) => subTodo.id)]),
      ).toEqual([
        [5, [12]],
        [2, [13]],
      ]);
      expect(remaining[1]).toBe(other);
    });
  });

  describe('coversSubTodo', () => {
    it.each<{ name: string; deletion: TodoDeletionTarget; expected: boolean }>([
      {
        name: '그 할 일을 지우면 하위 할 일도 지워진다',
        deletion: { kind: 'todo', todo: SHOPPING },
        expected: true,
      },
      {
        name: '다른 할 일을 지우면 그대로다',
        deletion: { kind: 'todo', todo: SINGLE },
        expected: false,
      },
      {
        name: '같은 할 일의 다른 하위 할 일을 지우면 그대로다',
        deletion: { kind: 'sub-todo', todo: SHOPPING, subTodo: BREAD },
        expected: false,
      },
    ])('$name', ({ deletion, expected }) => {
      // When
      const isCovered = TodoDeletionPolicy.coversSubTodo(deletion, MILK_DELETION);

      // Then
      expect(isCovered).toBe(expected);
    });
  });
});
