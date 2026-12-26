import '@src/shared/i18n/init';
import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import type { TodoDeletionTarget } from '../domains/todo-deletion.model';
import { formatTodoDeletionMessage } from './todo-deletion.view-model';

const TODO: TodoDeletionTarget = { kind: 'todo', todo: createParentTodo() };
const SUB_TODO: TodoDeletionTarget = {
  kind: 'sub-todo',
  todo: createParentTodo(),
  subTodo: createSubTodo(),
};

describe('formatTodoDeletionMessage', () => {
  it.each([
    { name: '할 일 하나', deletions: [TODO], expected: '할 일을 삭제했어요' },
    { name: '하위 할 일 하나', deletions: [SUB_TODO], expected: '하위 할 일을 삭제했어요' },
    {
      name: '이어서 지운 것은 함께 센다',
      deletions: [TODO, SUB_TODO],
      expected: '할 일 2개를 삭제했어요',
    },
  ])('$name', ({ deletions, expected }) => {
    // When
    const message = formatTodoDeletionMessage(deletions);

    // Then
    expect(message).toBe(expected);
  });
});
