import { type DateFormatContext } from '@src/shared/date/format/date-format';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import {
  formatTodoTime,
  findReminderMinutes,
  getMaxReminderMinutes,
  findAvailableReminderMinutes,
} from './todo-time.view-model';

const SEOUL: DateFormatContext = { locale: 'ko-KR', timezone: 'Asia/Seoul' };
const NEW_YORK: DateFormatContext = { locale: 'ko-KR', timezone: 'America/New_York' };

describe('formatTodoTime', () => {
  it.each([SEOUL, NEW_YORK])('어느 기기 시간대든 고른 시각 그대로다 (%o)', (context) => {
    // Given
    const todo = createParentTodo({ localTime: '10:00', isAllDay: false });
    // When
    const label = formatTodoTime(todo, 'TWENTY_FOUR_HOUR', context);
    // Then
    expect(label).toBe('10:00');
  });

  it('종일이거나 시각이 없으면 표시하지 않는다', () => {
    // Given
    const allDayTodo = createParentTodo({ localTime: '10:00', isAllDay: true });
    const noTimeTodo = createParentTodo({ localTime: null, isAllDay: false });
    // When
    const allDay = formatTodoTime(allDayTodo, 'TWELVE_HOUR', SEOUL);
    const noTime = formatTodoTime(noTimeTodo, 'TWELVE_HOUR', SEOUL);
    // Then
    expect(allDay).toBeNull();
    expect(noTime).toBeNull();
  });
});

describe('findReminderMinutes', () => {
  it.each([
    ['2026-12-18T09:00:00+09:00', SEOUL, 8, 35, 25],
    ['2026-12-18T00:10:00+09:00', SEOUL, 23, 45, 25],
    ['2026-12-18T09:00:00+09:00', SEOUL, 7, 0, 120],
    ['2026-12-18T09:00:00+09:00', SEOUL, 6, 59, null],
    ['2026-12-18T09:00:00+09:00', SEOUL, 9, 0, null],
    ['2026-03-08T03:15:00-04:00', NEW_YORK, 1, 45, 30],
    ['2026-03-08T03:15:00-04:00', NEW_YORK, 2, 45, null],
    ['2026-11-01T02:05:00-05:00', NEW_YORK, 1, 55, 10],
  ] as const)(
    '%s (%o) 기준 %i:%i 알림의 실제 간격과 범위를 확인한다',
    (start, context, hour, minute, expected) => {
      // Given
      const startsAtMs = Date.parse(start);
      // When
      const minutes = findReminderMinutes(startsAtMs, { hour, minute }, context.timezone);
      // Then
      expect(minutes).toBe(expected);
    },
  );
});

describe('findAvailableReminderMinutes', () => {
  it.each([
    { start: '09:00', recurring: false, selected: [], expected: null },
    { start: '09:01', recurring: false, selected: [], expected: null },
    { start: '09:02', recurring: false, selected: [], expected: 1 },
    { start: '09:02', recurring: false, selected: [1], expected: null },
    { start: '09:03', recurring: false, selected: [2], expected: 1 },
    { start: '09:00', recurring: true, selected: [60], expected: 10 },
    { start: '12:00', recurring: false, selected: [30, 10], expected: null },
  ])(
    '9시 기준 $start 시작, 반복 $recurring, 기존 $selected일 때 추가 가능한 알림',
    ({ start, recurring, selected, expected }) => {
      // Given
      const startsAt = Date.parse('2026-12-18T' + start + ':00Z');
      const now = Date.parse('2026-12-18T09:00:00Z');
      // When
      const max = getMaxReminderMinutes(startsAt, now, recurring);
      const available = findAvailableReminderMinutes(selected, max);
      // Then
      expect(available).toBe(expected);
    },
  );
});
