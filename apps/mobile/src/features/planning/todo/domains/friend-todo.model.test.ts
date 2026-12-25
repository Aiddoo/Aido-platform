import { createTodoCategorySummary } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createSentNudgeAvailability } from '@src/shared/domains/nudge-availability.model';

import { createFriendTodo, createFriendTodoListResult } from '../__tests__/sub-todo.fixtures';
import { FriendTodoListPolicy } from './friend-todo.model';

describe('FriendTodoListPolicy', () => {
  describe('groupByCategory', () => {
    it('할 일이 가진 카테고리로 묶고 카테고리 id 순으로 놓는다', () => {
      // Given
      const workout = createTodoCategorySummary({ id: 7, name: '운동' });
      const study = createTodoCategorySummary({ id: 3, name: '공부' });
      const run = createFriendTodo({ id: 1, category: workout });
      const read = createFriendTodo({ id: 2, category: study });
      const swim = createFriendTodo({ id: 3, category: workout });

      // When
      const groups = FriendTodoListPolicy.groupByCategory(
        createFriendTodoListResult({ todos: [run, read, swim] }),
      );

      // Then
      expect(groups).toEqual([
        { category: study, todos: [read] },
        { category: workout, todos: [run, swim] },
      ]);
    });

    it('할 일이 없으면 묶음도 없다', () => {
      // When
      const groups = FriendTodoListPolicy.groupByCategory(createFriendTodoListResult());

      // Then
      expect(groups).toEqual([]);
    });
  });

  describe('getRemainingCount', () => {
    it.each([
      { name: '끝내지 않은 할 일만 센다', completed: [false, true, false], expected: 2 },
      { name: '모두 끝냈으면 0이다', completed: [true, true], expected: 0 },
      { name: '할 일이 없으면 0이다', completed: [], expected: 0 },
    ])('$name', ({ completed, expected }) => {
      // Given
      const list = createFriendTodoListResult({
        todos: completed.map((isDone, index) =>
          createFriendTodo({ id: index + 1, completed: isDone }),
        ),
      });

      // When
      const remainingCount = FriendTodoListPolicy.getRemainingCount(list);

      // Then
      expect(remainingCount).toBe(expected);
    });
  });

  describe('withNudgeAvailability', () => {
    it('그 할 일의 상태만 바꾸고 나머지 줄은 같은 객체로 둔다', () => {
      // Given
      const read = createFriendTodo({ id: 1 });
      const run = createFriendTodo({ id: 2 });
      const nudgeAvailability = createSentNudgeAvailability();

      // When
      const next = FriendTodoListPolicy.withNudgeAvailability(
        createFriendTodoListResult({ todos: [read, run] }),
        { todoId: read.id, nudgeAvailability },
      );

      // Then
      expect(next.todos[0]).toEqual({ ...read, nudgeAvailability });
      expect(next.todos[1]).toBe(run);
    });

    it('그 할 일이 없으면 받은 목록을 그대로 돌린다', () => {
      // Given
      const list = createFriendTodoListResult({ todos: [createFriendTodo({ id: 1 })] });

      // When
      const next = FriendTodoListPolicy.withNudgeAvailability(list, {
        todoId: 99,
        nudgeAvailability: createSentNudgeAvailability(),
      });

      // Then
      expect(next).toBe(list);
    });
  });
});
