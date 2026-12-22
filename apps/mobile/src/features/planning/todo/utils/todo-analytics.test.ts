import { createDateKey } from '@src/testing/date-key';

import { createTodoFormValues, PLAIN_TODO_CREATION } from '../__tests__/todo.fixtures';
import { toTodoCreatedMetrics, toTodoEditedFields } from './todo-analytics';

describe('toTodoEditedFields', () => {
  it('고친 칸을 넣은 순서와 상관없이 폼 순서로 쉼표로 잇는다', () => {
    // Given
    const fields = { isAllDay: true, title: '장보기', categoryId: 3 };
    // When
    const edited = toTodoEditedFields(fields);
    // Then
    expect(edited).toBe('title,categoryId,isAllDay');
  });

  it('우선순위와 알림은 고친 칸의 이름만 남긴다', () => {
    // Given
    const fields = { reminderMinutes: [25], priority: 'HIGH' as const };
    // When
    const edited = toTodoEditedFields(fields);
    // Then
    expect(edited).toBe('priority,reminderMinutes');
  });

  it('칸 하나만 고치면 그 칸 이름이다', () => {
    // When
    const edited = toTodoEditedFields({ categoryId: 3 });
    // Then
    expect(edited).toBe('categoryId');
  });

  it('칸을 고치지 않고 반복만 끝내면 repeat이다', () => {
    // When
    const edited = toTodoEditedFields({}, { repeat: null });
    // Then
    expect(edited).toBe('repeat');
  });

  it('칸과 반복을 함께 바꾸면 고친 칸만 남는다', () => {
    // When
    const edited = toTodoEditedFields({ title: '장보기' }, { repeat: null });
    // Then
    expect(edited).toBe('title');
  });

  it('칸도 반복도 바꾸지 않으면 보내지 않는다', () => {
    // When
    const edited = toTodoEditedFields({});
    // Then
    expect(edited).toBeUndefined();
  });
});

describe('toTodoCreatedMetrics', () => {
  it('한 번짜리 할 일은 반복 칸 없이 manual로 센다', () => {
    // Given
    const values = createTodoFormValues({
      isAllDay: false,
      scheduledTime: '09:30',
      priority: 'HIGH',
      reminderMinutes: [10],
      visibility: 'PRIVATE',
    });
    // When
    const metrics = toTodoCreatedMetrics(values, PLAIN_TODO_CREATION.composition);
    // Then
    expect(metrics).toStrictEqual({
      source: 'manual',
      creation_entry: 'manual',
      is_recurring: false,
      has_scheduled_time: true,
      is_all_day: false,
      visibility: 'PRIVATE',
      priority: 'HIGH',
      reminder_mode: 'custom',
      reminder_count: 1,
      sub_todo_count: 0,
      has_title_schedule: false,
      is_copy: false,
    });
  });

  it('반복 할 일은 recurring으로 세고 주기와 끝 종류를 함께 보낸다', () => {
    // Given
    const values = createTodoFormValues({
      repeat: {
        frequency: 'DAILY',
        end: { type: 'UNTIL', date: createDateKey('2026-04-08') },
      },
    });
    // When
    const metrics = toTodoCreatedMetrics(values, PLAIN_TODO_CREATION.composition);
    // Then
    expect(metrics).toStrictEqual({
      source: 'manual',
      creation_entry: 'recurring',
      is_recurring: true,
      has_scheduled_time: false,
      is_all_day: true,
      visibility: 'PUBLIC',
      priority: 'NONE',
      reminder_mode: 'all_day',
      reminder_count: 0,
      repeat_frequency: 'DAILY',
      repeat_end: 'UNTIL',
      sub_todo_count: 0,
      has_title_schedule: false,
      is_copy: false,
    });
  });

  it('작성 창을 어떻게 썼는지는 글 없이 수와 여부만 보낸다', () => {
    // Given
    const values = createTodoFormValues({ title: '내일 3시 회의' });
    // When
    const metrics = toTodoCreatedMetrics(values, {
      subTodoCount: 3,
      hasTitleSchedule: true,
      isCopy: true,
    });
    // Then
    expect(metrics).toMatchObject({ sub_todo_count: 3, has_title_schedule: true, is_copy: true });
    expect(JSON.stringify(metrics)).not.toContain('회의');
  });

  it('종일이면 폼에 남은 시각을 시각이 있는 것으로 세지 않는다', () => {
    // Given
    const values = createTodoFormValues({ isAllDay: true, scheduledTime: '09:30' });
    // When
    const metrics = toTodoCreatedMetrics(values, PLAIN_TODO_CREATION.composition);
    // Then
    expect(metrics.has_scheduled_time).toBe(false);
  });
});
