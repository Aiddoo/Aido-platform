import { createDateKey } from '@src/testing/date-key';

import { createWidgetDay, createWidgetSummary } from '../__tests__/widget-snapshot.fixtures';
import { toLoggedOutWidgetDay, toWidgetDay } from './widget-snapshot.mapper';

const FORMAT = {
  strings: createWidgetDay().strings,
  locale: 'ko',
  timeFormat: 'TWELVE_HOUR',
} as const;
const RECORDS = {
  completions: [{ date: createDateKey('2026-07-12'), status: 'remaining' }],
  yearCompleteDates: [createDateKey('2026-01-02')],
} as const;

describe('toWidgetDay', () => {
  it.each([
    [0, 'empty'],
    [1, 'data'],
  ] as const)('할 일 %i개면 %s 상태다', (totalTodos, expected) => {
    // When
    const { state } = toWidgetDay(createWidgetSummary({ totalTodos }), RECORDS, FORMAT);

    // Then
    expect(state).toBe(expected);
  });

  it('요약에 완료 기록과 표기를 더한다', () => {
    // When
    const day = toWidgetDay(createWidgetSummary(), RECORDS, FORMAT);

    // Then
    expect(day).toMatchObject({
      date: '2026-07-12',
      totalTodos: 5,
      completedTodos: 3,
      currentStreak: 12,
      ...RECORDS,
      ...FORMAT,
    });
    expect(day.topTodos.map((todo) => todo.scheduledLocalTime)).toEqual([null, '15:00']);
  });

  it('한 해 기록을 아직 받지 못했으면 비운 채 둔다', () => {
    // When
    const day = toWidgetDay(
      createWidgetSummary(),
      { completions: [], yearCompleteDates: null },
      FORMAT,
    );

    // Then
    expect(day.yearCompleteDates).toBeNull();
  });
});

describe('toLoggedOutWidgetDay', () => {
  it('할 일도 기록도 없는 로그아웃 하루를 만든다', () => {
    // When
    const day = toLoggedOutWidgetDay(createDateKey('2026-07-12'), FORMAT);

    // Then
    expect(day).toEqual({
      state: 'loggedOut',
      date: '2026-07-12',
      totalTodos: 0,
      completedTodos: 0,
      currentStreak: 0,
      topTodos: [],
      completions: [],
      yearCompleteDates: null,
      ...FORMAT,
    });
  });
});
