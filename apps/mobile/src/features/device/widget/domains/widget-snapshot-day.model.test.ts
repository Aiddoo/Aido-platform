import {
  createCategoryCompletion,
  createDailyCompletion,
} from '@src/features/planning/todo/__tests__/daily-completion.fixtures';
import { DailyCompletionPolicy } from '@src/features/planning/todo/domains/daily-completion.model';
import { createDateKey } from '@src/testing/date-key';

import { createWidgetDay, createWidgetSummary } from '../__tests__/widget-snapshot.fixtures';
import {
  createWidgetCalendarCompletions,
  createWidgetDayCompletion,
  createWidgetYearCompleteDates,
  type WidgetDayCompletion,
  WidgetSnapshotDayPolicy,
} from './widget-snapshot-day.model';

describe('createWidgetDayCompletion', () => {
  it.each([
    { completedTodos: 0, expected: 'remaining' },
    { completedTodos: 1, expected: 'remaining' },
    { completedTodos: 2, expected: 'complete' },
  ])(
    '둘 가운데 $completedTodos개를 끝낸 날은 앱 달력의 판정과 같이 $expected다',
    ({ completedTodos, expected }) => {
      // Given
      const completion = createDailyCompletion({
        date: '2026-07-12',
        categoryBreakdown: [createCategoryCompletion({ totalTodos: 2, completedTodos })],
      });

      // When
      const { status } = createWidgetDayCompletion(completion.date, completion.isComplete);

      // Then
      expect(status).toBe(expected);
      expect(status === 'complete').toBe(
        DailyCompletionPolicy.getStatus(completion) === 'complete',
      );
    },
  );
});

describe('createWidgetCalendarCompletions', () => {
  const complete = (date: string): WidgetDayCompletion => ({
    date: createDateKey(date),
    status: 'complete',
  });

  it('그 달과 그 주만 남기고 그날은 달력 조회보다 새것인 요약으로 정한다', () => {
    // Given
    const summary = createWidgetSummary({
      date: createDateKey('2026-07-01'),
      totalTodos: 2,
      completedTodos: 2,
      isComplete: true,
    });
    const completions: WidgetDayCompletion[] = [
      complete('2026-06-27'),
      complete('2026-06-28'),
      { date: createDateKey('2026-07-01'), status: 'remaining' },
      complete('2026-07-31'),
      complete('2026-08-01'),
    ];

    // When
    const result = createWidgetCalendarCompletions(summary, completions);

    // Then
    // 7월 1일이 든 주는 6월 28일에 시작한다
    expect(result).toEqual([
      complete('2026-06-28'),
      complete('2026-07-01'),
      complete('2026-07-31'),
    ]);
  });

  it('그날 할 일이 없어졌으면 그날의 기록을 뺀다', () => {
    // Given
    const summary = createWidgetSummary({ totalTodos: 0, completedTodos: 0, topTodos: [] });

    // When
    const result = createWidgetCalendarCompletions(summary, [complete('2026-07-12')]);

    // Then
    expect(result).toEqual([]);
  });
});

describe('createWidgetYearCompleteDates', () => {
  it('그해만 남기고 그날은 한 해 조회보다 새것인 요약으로 정한다', () => {
    // Given
    const completeDates = ['2025-12-31', '2026-01-02', '2026-07-12'].map(createDateKey);

    // When
    const unfinished = createWidgetYearCompleteDates(
      createWidgetSummary({ isComplete: false }),
      completeDates,
    );
    const finished = createWidgetYearCompleteDates(
      createWidgetSummary({ isComplete: true }),
      completeDates,
    );

    // Then
    expect(unfinished).toEqual(['2026-01-02']);
    expect(finished).toEqual(['2026-01-02', '2026-07-12']);
  });
});

function createTodo(title: string, completed: boolean, scheduledLocalTime: string | null) {
  return { id: 1, title, completed, categoryColor: '#FF6B43', scheduledLocalTime };
}

describe('WidgetSnapshotDayPolicy', () => {
  describe('getRemainingCount', () => {
    it.each([
      { totalTodos: 99, completedTodos: 0, expected: 99 },
      { totalTodos: 100, completedTodos: 0, expected: 100 },
      { totalTodos: 100, completedTodos: 1, expected: 99 },
      { totalTodos: 1, completedTodos: 2, expected: 0 },
    ])(
      '$totalTodos개 가운데 $completedTodos개를 끝내면 $expected다',
      ({ totalTodos, completedTodos, expected }) => {
        // Given
        const day = createWidgetDay({ totalTodos, completedTodos });

        // When
        const remaining = WidgetSnapshotDayPolicy.getRemainingCount(day);

        // Then
        expect(remaining).toBe(expected);
      },
    );
  });

  describe('isAllDone', () => {
    it.each<{
      status: WidgetDayCompletion['status'];
      completedTodos: number;
      expected: boolean;
    }>([
      { status: 'complete', completedTodos: 2, expected: true },
      { status: 'remaining', completedTodos: 3, expected: false },
    ])(
      '저장된 개수와 달라도 그날의 요약이 $status이면 달성 여부는 $expected다',
      ({ status, completedTodos, expected }) => {
        // Given
        const day = createWidgetDay({
          date: createDateKey('2026-07-12'),
          totalTodos: 3,
          completedTodos,
          completions: [
            { date: createDateKey('2026-07-11'), status: 'complete' },
            { date: createDateKey('2026-07-12'), status },
          ],
        });

        // When
        const isAllDone = WidgetSnapshotDayPolicy.isAllDone(day);

        // Then
        expect(isAllDone).toBe(expected);
      },
    );

    it.each([
      { totalTodos: 0, completedTodos: 0, expected: false },
      { totalTodos: 3, completedTodos: 2, expected: false },
      { totalTodos: 3, completedTodos: 3, expected: true },
    ])(
      '그날의 기록이 없는 예전 스냅숏에서 $totalTodos개 중 $completedTodos개를 끝내면 $expected다',
      ({ totalTodos, completedTodos, expected }) => {
        // Given
        const day = createWidgetDay({ totalTodos, completedTodos });

        // When
        const isAllDone = WidgetSnapshotDayPolicy.isAllDone(day);

        // Then
        expect(isAllDone).toBe(expected);
      },
    );
  });

  describe('getTodosInOrder', () => {
    it('남은 것을 시각이 이른 순서로, 시각이 없는 것은 그 뒤에, 끝낸 것은 맨 뒤에 둔다', () => {
      // Given
      const day = createWidgetDay({
        topTodos: [
          createTodo('끝낸 아침', true, '07:00'),
          createTodo('시각 없음 1', false, null),
          createTodo('저녁', false, '19:30'),
          createTodo('시각 없음 2', false, null),
          createTodo('아침', false, '09:00'),
        ],
      });

      // When
      const todos = WidgetSnapshotDayPolicy.getTodosInOrder(day);

      // Then
      expect(todos.map((todo) => todo.title)).toEqual([
        '아침',
        '저녁',
        '시각 없음 1',
        '시각 없음 2',
        '끝낸 아침',
      ]);
    });
  });

  describe('getCompleteDates', () => {
    it('다 한 날만 고르고 할 일이 남은 날은 뺀다', () => {
      // Given
      const day = createWidgetDay({
        completions: [
          { date: createDateKey('2026-07-01'), status: 'complete' },
          { date: createDateKey('2026-07-02'), status: 'remaining' },
        ],
      });

      // When
      const dates = WidgetSnapshotDayPolicy.getCompleteDates(day);

      // Then
      expect(dates).toEqual(['2026-07-01']);
    });
  });

  describe('getCompleteDatesInMonth', () => {
    it('그날이 든 주 때문에 받은 옆 달의 날은 뺀다', () => {
      // Given
      const day = createWidgetDay({
        date: createDateKey('2026-07-01'),
        completions: [
          { date: createDateKey('2026-06-30'), status: 'complete' },
          { date: createDateKey('2026-07-01'), status: 'complete' },
        ],
      });

      // When
      const dates = WidgetSnapshotDayPolicy.getCompleteDatesInMonth(day);

      // Then
      expect(dates).toEqual(['2026-07-01']);
    });
  });
});
