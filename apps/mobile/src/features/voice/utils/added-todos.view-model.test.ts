import '@src/shared/i18n/init';
import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';

import { formatAddedTodos } from './added-todos.view-model';

const CONTEXT = { formatSchedule: () => '내일' };

describe('formatAddedTodos', () => {
  it('하나를 적으면 언제 무엇인지 알린다', () => {
    // Given
    const added = createParentTodo({ title: '치과' });

    // When
    const result = formatAddedTodos({ origin: 'spoken', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('내일 · 치과');
  });

  it('말한 글을 그대로 하나로 적으면 긴 제목 대신 하나로 적었다고 알린다', () => {
    // Given
    const added = createParentTodo({ title: '치과 가고 장보기' });

    // When
    const result = formatAddedTodos({ origin: 'whole', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('내일 · 할 일 하나로 적었어요');
  });

  it('여럿을 적으면 몇 개인지만 알린다', () => {
    // Given
    const todos = [createParentTodo({ id: 1 }), createParentTodo({ id: 2 })];

    // When
    const result = formatAddedTodos({ origin: 'plan', todos }, CONTEXT);

    // Then
    expect(result).toBe('할 일 2개를 적었어요');
  });
});
