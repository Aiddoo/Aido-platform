import { createTodoCategorySummary } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import {
  createParentTodo,
  createSubTodo,
} from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import { createDateKey } from '@src/testing/date-key';

import { createTodoCopy } from './todo-copy.model';

const TODAY = createDateKey('2026-12-21');
const MOMENT = { todayKey: TODAY, timezone: 'Asia/Seoul' };

describe('createTodoCopy', () => {
  it('제목·시간·카테고리·우선순위·알림·공개 범위를 가져오고 하위 할 일은 완료 표시 없이 제목만 가져온다', () => {
    // Given
    const todo = createParentTodo({
      title: '운동',
      startDate: TODAY,
      category: createTodoCategorySummary({ id: 3, name: '건강' }),
      isAllDay: false,
      localTime: '09:30',
      priority: 'HIGH',
      reminderMinutes: [10],
      visibility: 'PRIVATE',
      completed: true,
      commentCount: 4,
      subTodos: [
        createSubTodo({ id: 1, title: '스트레칭', completed: true }),
        createSubTodo({ id: 2, title: '달리기' }),
      ],
    });

    // When
    const copy = createTodoCopy(todo, MOMENT);

    // Then
    expect(copy).toStrictEqual({
      title: '운동',
      categoryId: 3,
      startDate: TODAY,
      endDate: null,
      scheduledTime: '09:30',
      isAllDay: false,
      priority: 'HIGH',
      reminderMinutes: [10],
      visibility: 'PRIVATE',
      subTodoTitles: ['스트레칭', '달리기'],
    });
  });

  it.each([
    { name: '지난 날의 할 일은 오늘로 옮긴다', startDate: '2026-12-20', expected: '2026-12-21' },
    { name: '오늘 할 일은 오늘 그대로다', startDate: '2026-12-21', expected: '2026-12-21' },
    { name: '앞날의 할 일은 그 날 그대로다', startDate: '2026-12-22', expected: '2026-12-22' },
  ])('$name', ({ startDate, expected }) => {
    // Given
    const todo = createParentTodo({ startDate: createDateKey(startDate) });

    // When
    const copy = createTodoCopy(todo, MOMENT);

    // Then
    expect(copy.startDate).toBe(expected);
  });

  it('지난 여러 날 할 일은 오늘부터 같은 길이로 옮긴다', () => {
    // Given
    const todo = createParentTodo({
      startDate: createDateKey('2026-12-10'),
      endDate: createDateKey('2026-12-12'),
    });

    // When
    const copy = createTodoCopy(todo, MOMENT);

    // Then
    expect(copy).toMatchObject({ startDate: '2026-12-21', endDate: '2026-12-23' });
  });

  it('반복 회차를 복제해도 반복 규칙은 가져오지 않아 그날 하루짜리가 된다', () => {
    // Given
    const todo = createParentTodo({
      startDate: TODAY,
      recurrenceGroupId: 'series-1',
      repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
    });

    // When
    const copy = createTodoCopy(todo, MOMENT);

    // Then
    expect(copy).not.toHaveProperty('repeat');
    expect(copy).not.toHaveProperty('recurrenceGroupId');
  });
});
