import type { DateFormatContext } from '@src/shared/date/format/date-format';
import { createDateKey } from '@src/testing/date-key';

import {
  getCalendarPageRange,
  getCalendarPageWeekCount,
  getCalendarPageWeeks,
  getSelectedPageMonth,
  shiftCalendarDateKey,
} from './calendar-grid.view-model';

const CONTEXT: DateFormatContext = { locale: 'ko-KR', timezone: 'Asia/Seoul' };

describe('getSelectedPageMonth', () => {
  it.each([
    { name: '달 안의 주', date: '2026-12-16', month: '2026-12-01' },
    { name: '두 달에 걸친 주의 앞쪽 날', date: '2026-11-30', month: '2026-11-01' },
    { name: '두 달에 걸친 주의 뒤쪽 날', date: '2026-12-05', month: '2026-11-01' },
    { name: '해를 넘기는 주의 새해 첫날', date: '2027-01-01', month: '2026-12-01' },
  ])('주 보기는 $name이면 그 주를 덮는 $month 달 하나로 받는다', ({ date, month }) => {
    // When
    const selectedMonth = getSelectedPageMonth('week', createDateKey(date));

    // Then
    expect(selectedMonth).toBe(month);
  });

  it('월 보기는 같은 달의 어느 날을 골라도 같은 달을 받는다', () => {
    // When
    const months = ['2028-02-01', '2028-02-29'].map((date) =>
      getSelectedPageMonth('month', createDateKey(date)),
    );

    // Then
    expect(months).toEqual(['2028-02-01', '2028-02-01']);
  });
});

describe('getCalendarPageWeeks', () => {
  it.each([
    { name: '일요일에 시작하는 28일', month: '2026-02-01', weekCount: 4 },
    { name: '월요일에 시작하는 윤년 2월', month: '2016-02-01', weekCount: 5 },
    { name: '1월', month: '2027-01-01', weekCount: 6 },
    { name: '12월', month: '2026-12-01', weekCount: 5 },
    { name: '토요일에 시작하는 31일', month: '2026-08-01', weekCount: 6 },
  ])('$name은 $weekCount줄이고 받는 기간과 칸의 처음과 끝이 같다', ({ month, weekCount }) => {
    // Given
    const pageKey = createDateKey(month);

    // When
    const days = getCalendarPageWeeks('month', pageKey, CONTEXT).flat();

    // Then
    expect(days).toHaveLength(weekCount * 7);
    expect(getCalendarPageWeekCount('month', pageKey)).toBe(weekCount);
    expect({ startDate: days[0]?.dateKey, endDate: days.at(-1)?.dateKey }).toEqual(
      getCalendarPageRange('month', pageKey),
    );
  });
});

describe('shiftCalendarDateKey', () => {
  it.each([
    { view: 'week', step: 1, expected: '2026-10-18', name: '다음 주 일요일' },
    { view: 'week', step: -1, expected: '2026-10-04', name: '지난주 일요일' },
    { view: 'month', step: 1, expected: '2026-11-01', name: '다음 달 1일' },
    { view: 'month', step: -1, expected: '2026-09-01', name: '지난달 1일' },
    { view: 'year', step: 1, expected: '2027-10-14', name: '다음 해의 같은 날' },
    { view: 'year', step: -1, expected: '2025-10-14', name: '지난해의 같은 날' },
  ] as const)('$view 보기에서 $step칸 옮기면 $name이다', ({ view, step, expected }) => {
    // When
    const next = shiftCalendarDateKey({ view, dateKey: createDateKey('2026-10-14'), step });

    // Then
    expect(next).toBe(expected);
  });

  it('윤일에서 해를 옮기면 2월 마지막 날이다', () => {
    // When
    const next = shiftCalendarDateKey({
      view: 'year',
      dateKey: createDateKey('2028-02-29'),
      step: 1,
    });

    // Then
    expect(next).toBe('2029-02-28');
  });
});
