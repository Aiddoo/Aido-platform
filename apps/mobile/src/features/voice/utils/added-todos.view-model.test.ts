import '@src/shared/i18n/init';
import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { createDateKey } from '@src/testing/date-key';

import { formatAddedTodos } from './added-todos.view-model';

const CONTEXT = {
  todayKey: createDateKey('2026-11-05'),
  timeFormat: 'TWELVE_HOUR',
  dateFormatContext: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
} as const;

describe('formatAddedTodos', () => {
  it.each<{ scenario: string; todo: Partial<Todo>; expected: RegExp }>([
    {
      scenario: '날짜만 있으면 날짜와 제목',
      todo: { localTime: null },
      expected: /^내일 · 치과$/,
    },
    {
      scenario: '시각이 있으면 날짜와 시각과 제목',
      todo: { localTime: '15:00' },
      expected: /^내일 오후\s3:00 · 치과$/,
    },
    {
      scenario: '하루짜리 반복이면 시작일 대신 반복 규칙과 제목',
      todo: {
        repeat: { frequency: 'WEEKLY', interval: 1, weekdays: ['MON'], end: { type: 'NEVER' } },
      },
      expected: /^매주 월.* · 치과$/,
    },
  ])('하나를 적었을 때 $scenario으로 알린다', ({ todo, expected }) => {
    // Given
    const added = createParentTodo({
      title: '치과',
      startDate: createDateKey('2026-11-06'),
      ...todo,
    });

    // When
    const result = formatAddedTodos({ origin: 'spoken', todos: [added] }, CONTEXT);

    // Then
    expect(result).toMatch(expected);
  });

  it('말한 글을 그대로 하나로 적으면 긴 제목 대신 하나로 적었다고 알린다', () => {
    // Given
    const added = createParentTodo({
      title: '치과 가고 장보기',
      startDate: createDateKey('2026-11-05'),
    });

    // When
    const result = formatAddedTodos({ origin: 'whole', todos: [added] }, CONTEXT);

    // Then
    expect(result).toBe('오늘 · 할 일 하나로 적었어요');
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
