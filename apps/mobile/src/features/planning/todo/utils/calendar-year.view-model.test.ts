import { getYearMonths } from '@src/shared/date/calendar-year';
import { createDateKey } from '@src/testing/date-key';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { getCompleteDayCount, getYearDayMarks } from './calendar-year.view-model';

const TODAY = createDateKey('2026-12-25');
const YEAR = createDateKey('2026-01-01');

const DONE = createCategoryCompletion({ categoryId: 1, color: '#1f86e8', completedTodos: 1 });
const LEFT = createCategoryCompletion({ categoryId: 2, color: '#1f9d4d', totalTodos: 2 });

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
