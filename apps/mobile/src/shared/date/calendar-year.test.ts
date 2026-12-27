import { createDateKey } from '@src/testing/date-key';

import { getYearMonths } from './calendar-year';

const TODAY = createDateKey('2026-12-25');
const YEAR = createDateKey('2026-01-01');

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
