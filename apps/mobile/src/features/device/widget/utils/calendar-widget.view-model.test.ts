import {
  createCategoryCompletion,
  createDailyCompletion,
} from '@src/features/planning/todo/__tests__/daily-completion.fixtures';
import { DailyCompletionPolicy } from '@src/features/planning/todo/domains/daily-completion.model';
import { createDateKey } from '@src/testing/date-key';

import { createWidgetDay } from '../__tests__/widget-snapshot.fixtures';
import type { WidgetSnapshotStatus } from '../domains/widget-snapshot.model';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import {
  getCalendarWidgetProps,
  getWidgetCompletions,
  toWidgetDayCompletion,
} from './calendar-widget.view-model';

function getCalendar(day: WidgetDay, status: WidgetSnapshotStatus = day.state) {
  return getCalendarWidgetProps(day, status, 'aido');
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

describe('getWidgetCompletions', () => {
  it('그 달과 그 주만 남기고 그날은 달력 조회보다 새것인 요약으로 정한다', () => {
    // Given
    const completions = [
      complete('2026-06-27'),
      complete('2026-06-28'),
      remaining('2026-07-01'),
      complete('2026-07-31'),
      complete('2026-08-01'),
    ];

    // When
    const result = getWidgetCompletions(
      { date: createDateKey('2026-07-01'), totalTodos: 2, isComplete: true },
      completions,
    );

    // Then
    // 7월 1일이 든 주는 6월 28일에 시작한다
    expect(result).toEqual([
      complete('2026-06-28'),
      complete('2026-07-01'),
      complete('2026-07-31'),
    ]);
  });

  it('그날 할 일이 없어졌으면 그날의 기록을 뺀다', () => {
    // When
    const result = getWidgetCompletions(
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
    const day = createWidgetDay({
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
    const day = createWidgetDay({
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
    const day = createWidgetDay({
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
    const { strings } = createWidgetDay();
    const day = createWidgetDay({
      currentStreak,
      strings: { ...strings, streak: `${currentStreak}일 연속` },
    });

    // When
    const { streakLabel } = getCalendar(day);

    // Then
    expect(streakLabel).toBe(expected);
  });

  it('지난 값은 다 한 날만 남기고 오늘·남은 날·다 한 날 수·다음 할 일을 뺀다', () => {
    // Given
    const day = createWidgetDay({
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
      addTodo: undefined,
      summary: day.strings.stale.title,
    });
  });

  it('완료 기록을 아직 받지 못했으면 다 한 날 수 없이 이번 달만 그린다', () => {
    // Given
    const day = createWidgetDay();

    // When
    const calendar = getCalendar(day);

    // Then
    expect(calendar.monthLabel).toBe('7월');
    expect(calendar.weekdayLabels).toEqual(['일', '월', '화', '수', '목', '금', '토']);
    expect(calendar.weeks).toHaveLength(5);
    expect(calendar.completeDays).toBeUndefined();
  });

  it('이번 주는 옆 달의 날도 비우지 않고 다 한 날 수에는 넣지 않는다', () => {
    // Given
    // 7월 1일이 든 주는 6월 28일에 시작한다
    const day = createWidgetDay({
      date: createDateKey('2026-07-01'),
      completions: [complete('2026-06-30'), complete('2026-07-01')],
    });

    // When
    const { thisWeek, completeDays } = getCalendar(day);

    // Then
    expect(thisWeek.map(({ dayLabel, tone }) => [dayLabel, tone])).toEqual([
      ['28', 'plain'],
      ['29', 'plain'],
      ['30', 'complete'],
      ['1', 'complete'],
      ['2', 'plain'],
      ['3', 'plain'],
      ['4', 'plain'],
    ]);
    expect(completeDays).toEqual({ count: '1', label: '이번 달에 다 한 날 1일' });
  });

  it.each([
    { status: 'data', completedTodos: 3, summary: '2개 남았어요', footnote: '내일 또 만나요' },
    { status: 'data', completedTodos: 5, summary: '오늘은 다 했어요', footnote: '내일 또 만나요' },
    { status: 'empty', completedTodos: 0, summary: '오늘은 비었어요', footnote: '할 일 만들기' },
  ] as const)(
    '다음 할 일이 없으면 그 자리에 할 수 있는 일을 적는다($summary)',
    ({ status, completedTodos, summary, footnote }) => {
      // Given
      const day = createWidgetDay({ completedTodos });

      // When
      const calendar = getCalendar(day, status);

      // Then
      expect(calendar).toMatchObject({ summary, footnote, nextTodo: undefined });
    },
  );

  it('로그아웃은 달력 대신 로그인 안내를 전한다', () => {
    // When
    const { notice } = getCalendar(createWidgetDay({ state: 'loggedOut' }));

    // Then
    expect(notice).toMatchObject({ kind: 'loggedOut', title: '반가워요' });
  });
});
