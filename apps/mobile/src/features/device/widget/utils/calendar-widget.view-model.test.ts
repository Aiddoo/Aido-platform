import {
  createCategoryCompletion,
  createDailyCompletion,
} from '@src/features/planning/todo/__tests__/daily-completion.fixtures';
import { DailyCompletionPolicy } from '@src/features/planning/todo/domains/daily-completion.model';
import { createDateKey } from '@src/testing/date-key';

import { createWidgetDaySnapshot } from '../__tests__/widget-snapshot.fixtures';
import { toWidgetProps } from '../apis/widget-props.mapper';
import type { WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { StoredWidgetDay } from '../schemas/widget-snapshot-storage.schema';
import {
  getCalendarWidgetProps,
  getWidgetMonthCompletions,
  toWidgetDayCompletion,
} from './calendar-widget.view-model';

function getCalendar(day: StoredWidgetDay, status: WidgetSnapshotStatus = day.state) {
  return getCalendarWidgetProps(day, status, toWidgetProps(day, status, 'aido'));
}

const complete = (date: string) => ({ date: createDateKey(date), status: 'complete' }) as const;
const remaining = (date: string) => ({ date: createDateKey(date), status: 'remaining' }) as const;

describe('toWidgetDayCompletion', () => {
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
      const { status } = toWidgetDayCompletion(completion);

      // Then
      expect(status).toBe(expected);
      expect(status === 'complete').toBe(
        DailyCompletionPolicy.getStatus(completion) === 'complete',
      );
    },
  );
});

describe('getWidgetMonthCompletions', () => {
  it('그 달만 남기고 그날은 달력 조회보다 새것인 요약으로 정한다', () => {
    // Given
    const completions = [
      complete('2026-06-30'),
      complete('2026-07-01'),
      remaining('2026-07-12'),
      remaining('2026-08-01'),
    ];

    // When
    const result = getWidgetMonthCompletions(
      { date: createDateKey('2026-07-12'), totalTodos: 2, isComplete: true },
      completions,
    );

    // Then
    expect(result).toEqual([complete('2026-07-01'), complete('2026-07-12')]);
  });

  it('그날 할 일이 없어졌으면 그날의 기록을 뺀다', () => {
    // When
    const result = getWidgetMonthCompletions(
      { date: createDateKey('2026-07-12'), totalTodos: 0, isComplete: false },
      [complete('2026-07-12')],
    );

    // Then
    expect(result).toEqual([]);
  });
});

describe('getCalendarWidgetProps', () => {
  it('여섯 줄인 달은 여섯 줄로 그리고 다른 달의 날은 비운다', () => {
    // Given
    // 2026년 8월은 토요일에 시작해 31일이 여섯째 줄이다
    const day = createWidgetDaySnapshot({
      date: createDateKey('2026-08-31'),
      completions: [complete('2026-07-31'), complete('2026-08-01')],
    });

    // When
    const { weeks } = getCalendar(day);

    // Then
    expect(weeks).toHaveLength(6);
    expect(weeks[0]?.map(({ tone }) => tone)).toEqual([
      'outside',
      'outside',
      'outside',
      'outside',
      'outside',
      'outside',
      'complete',
    ]);
    // 지난달의 마지막 날도 다 했지만 이 달의 띠와 잇지 않는다
    expect(weeks[0]?.[6]).toMatchObject({ joinsPrevious: false, joinsNext: false });
    expect(weeks[5]?.map(({ dayLabel, isToday }) => [dayLabel, isToday])[1]).toEqual(['31', true]);
  });

  it('이웃한 다 한 날은 같은 줄에서만 잇는다', () => {
    // Given
    // 11일이 토요일, 12일이 일요일이다
    const day = createWidgetDaySnapshot({
      date: createDateKey('2026-07-15'),
      completions: [complete('2026-07-10'), complete('2026-07-11'), complete('2026-07-12')],
    });

    // When
    const days = getCalendar(day)
      .weeks.flat()
      .filter(({ tone }) => tone === 'complete');

    // Then
    expect(
      days.map(({ dayLabel, joinsPrevious, joinsNext }) => [dayLabel, joinsPrevious, joinsNext]),
    ).toEqual([
      ['10', false, true],
      ['11', true, false],
      ['12', false, false],
    ]);
  });

  it('오늘부터 할 일이 남은 날만 굵게 하고 지난 날은 흐리게 둔다', () => {
    // Given
    const day = createWidgetDaySnapshot({
      completions: [remaining('2026-07-11'), remaining('2026-07-12'), remaining('2026-07-20')],
    });

    // When
    const days = getCalendar(day).weeks.flat();

    // Then
    expect(days.filter(({ tone }) => tone === 'remaining').map(({ date }) => date)).toEqual([
      '2026-07-12',
      '2026-07-20',
    ]);
  });

  it.each([
    { currentStreak: 1, expected: undefined },
    { currentStreak: 2, expected: '2일 연속' },
  ])('이어 온 날이 $currentStreak일이면 $expected로 적는다', ({ currentStreak, expected }) => {
    // Given
    const { strings } = createWidgetDaySnapshot();
    const day = createWidgetDaySnapshot({
      currentStreak,
      strings: { ...strings, streakLabel: `${currentStreak}일 연속` },
    });

    // When
    const { streakLabel } = getCalendar(day);

    // Then
    expect(streakLabel).toBe(expected);
  });

  it('지난 값은 다 한 날만 남기고 오늘·남은 날·다 한 날 수·다음 할 일을 뺀다', () => {
    // Given
    const day = createWidgetDaySnapshot({
      completions: [complete('2026-07-01'), remaining('2026-07-20')],
    });

    // When
    const calendar = getCalendar(day, 'stale');

    // Then
    const tones = calendar.weeks.flat().map(({ tone }) => tone);
    expect(tones.filter((tone) => tone === 'complete')).toHaveLength(1);
    expect(tones).not.toContain('remaining');
    expect(calendar.weeks.flat().some(({ isToday }) => isToday)).toBe(false);
    expect(calendar).toMatchObject({
      completeDays: undefined,
      streakLabel: undefined,
      nextTodo: undefined,
      addTodoUrl: undefined,
      summary: day.strings.staleTitle,
    });
  });

  it('1.19.0이 남긴 값은 완료 기록 없이 이번 달만 그린다', () => {
    // Given
    const day = createWidgetDaySnapshot();

    // When
    const calendar = getCalendar(day);

    // Then
    expect(calendar.monthLabel).toBe('7월');
    expect(calendar.weekdayLabels).toEqual(['일', '월', '화', '수', '목', '금', '토']);
    expect(calendar.weeks).toHaveLength(5);
    expect(calendar.completeDays).toBeUndefined();
  });
});
