import '@src/shared/i18n/init';
import { createTodoCategorySummary } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import {
  createParentTodo,
  createSubTodo,
} from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';

import { formatAddedTodos } from './added-todos.view-model';

const CONTEXT = {
  formatSchedule: () => '내일',
  formatReminder: ({ reminderMinutes }: Pick<Todo, 'reminderMinutes'>) =>
    reminderMinutes == null ? null : '10분 전 알림',
};

describe('formatAddedTodos', () => {
  it('하나를 적으면 언제 무엇을 어디에 적었는지 알린다', () => {
    // Given
    const added = createParentTodo({ title: '치과', category: createTodoCategorySummary() });

    // When
    const result = formatAddedTodos({ origin: 'plan', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('내일 · 치과 · 기본');
  });

  it('우선순위와 알림, 하위 할 일은 말한 것만 덧붙인다', () => {
    // Given
    const added = createParentTodo({
      title: '여행 준비',
      category: createTodoCategorySummary(),
      priority: 'HIGH',
      reminderMinutes: [10],
      subTodos: [
        createSubTodo({ id: 1, title: '여권' }),
        createSubTodo({ id: 2, title: '충전기' }),
      ],
    });

    // When
    const result = formatAddedTodos({ origin: 'plan', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('내일 · 여행 준비 · 기본 · P1 높음 · 10분 전 알림 · 하위 2개');
  });

  it('말한 글을 그대로 하나로 적으면 긴 제목 대신 하나로 적었다고 알린다', () => {
    // Given
    const added = createParentTodo({ title: '치과 가고 장보기' });

    // When
    const result = formatAddedTodos({ origin: 'whole', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('내일 · 할 일 하나로 추가했어요');
  });

  it('여럿을 적으면 몇 개인지만 알린다', () => {
    // Given
    const todos = [createParentTodo({ id: 1 }), createParentTodo({ id: 2 })];

    // When
    const result = formatAddedTodos({ origin: 'plan', todos }, CONTEXT);

    // Then
    expect(result).toBe('할 일 2개를 추가했어요');
  });
});
