import { createDateKey } from '@src/testing/date-key';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { getCompleteDayCount, getYearDayMarks, getYearMonths } from './calendar-year.view-model';

const TODAY = createDateKey('2026-12-25');
const YEAR = createDateKey('2026-01-01');

const DONE = createCategoryCompletion({ categoryId: 1, color: '#1f86e8', completedTodos: 1 });
const LEFT = createCategoryCompletion({ categoryId: 2, color: '#1f9d4d', totalTodos: 2 });

describe('getYearMonths', () => {
  it.each([
    { name: '평년', year: '2026-01-01', dayCount: 365, february: 28 },
    { name: '윤년', year: '2028-01-01', dayCount: 366, february: 29 },
  ])('$name은 $dayCount일이고 2월은 $february일이다', ({ year, dayCount, february }) => {
    // When
    const months = getYearMonths(createDateKey(year), TODAY);

    // Then
    expect(months).toHaveLength(12);
    expect(months.flatMap((month) => month.days)).toHaveLength(dayCount);
    expect(months[1]?.days).toHaveLength(february);
  });

  it.each([
    { name: '일요일에 시작하는 2월', monthIndex: 1, cellIndex: 0 },
    { name: '월요일에 시작하는 6월', monthIndex: 5, cellIndex: 1 },
    { name: '토요일에 시작하는 8월', monthIndex: 7, cellIndex: 6 },
  ])('$name의 1일은 첫 주의 $cellIndex번 칸이다', ({ monthIndex, cellIndex }) => {
    // When
    const months = getYearMonths(YEAR, TODAY);

    // Then
    expect(months[monthIndex]?.days[0]?.cellIndex).toBe(cellIndex);
  });

  it('오늘을 기준으로 지난날과 앞날을 가른다', () => {
    // When
    const december = getYearMonths(YEAR, TODAY)[11];

    // Then
    expect(december?.period).toBe('current');
    expect(december?.days.slice(23, 26).map((day) => day.period)).toEqual([
      'past',
      'current',
      'upcoming',
    ]);
  });
});

describe('getYearDayMarks', () => {
  it('할 일이 있던 지난날만 그날 가장 많은 카테고리 색으로 표시하고 오늘과 앞날에는 두지 않는다', () => {
    // Given
    const completions = {
      '2026-12-23': createDailyCompletion({ date: '2026-12-23', categoryBreakdown: [DONE, LEFT] }),
      '2026-12-24': createDailyCompletion({ date: '2026-12-24', categoryBreakdown: [DONE] }),
      [TODAY]: createDailyCompletion({ date: TODAY }),
      '2026-12-26': createDailyCompletion({ date: '2026-12-26' }),
    };

    // When
    const marks = getYearDayMarks(getYearMonths(YEAR, TODAY), completions);

    // Then
    expect(marks.map(({ color, isComplete }) => ({ color, isComplete }))).toEqual([
      { color: LEFT.color, isComplete: false },
      { color: DONE.color, isComplete: true },
    ]);
  });
});

describe('getCompleteDayCount', () => {
  it('그 달에서 다 한 날만 센다. 오늘을 다 했으면 오늘도 든다', () => {
    // Given
    const december = getYearMonths(YEAR, TODAY)[11];
    const completions = {
      '2026-11-30': createDailyCompletion({ date: '2026-11-30', categoryBreakdown: [DONE] }),
      '2026-12-23': createDailyCompletion({ date: '2026-12-23', categoryBreakdown: [LEFT] }),
      '2026-12-24': createDailyCompletion({ date: '2026-12-24', categoryBreakdown: [DONE] }),
      [TODAY]: createDailyCompletion({ date: TODAY, categoryBreakdown: [DONE] }),
    };

    // When
    const count = december == null ? null : getCompleteDayCount(december, completions);

    // Then
    expect(count).toBe(2);
  });
});
