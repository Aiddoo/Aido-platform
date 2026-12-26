import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import { range } from 'es-toolkit';

import {
  addDaysToDateKey,
  addMonthsToDateKey,
  type DateKey,
  getDayOfWeek,
  getDaysInDateKeyMonth,
  getMonthStartDateKey,
} from './date-key';
import { getDaysSinceCalendarWeekStart } from './week-start';

export type YearPeriod = 'past' | 'current' | 'upcoming';

interface YearDay {
  dateKey: DateKey;
  dayNumber: number;
  /** 그 달 첫 주의 첫 칸부터 센 자리 */
  cellIndex: number;
  period: YearPeriod;
}

export interface YearMonth {
  monthKey: DateKey;
  period: YearPeriod;
  days: readonly YearDay[];
}

function getPeriod(dateKey: DateKey, todayKey: DateKey): YearPeriod {
  if (dateKey === todayKey) {
    return 'current';
  }
  return dateKey < todayKey ? 'past' : 'upcoming';
}

/** 한 해(1월 1일)의 열두 달. 완료 기록 없이 날짜만으로 정해져, 기록을 받아도 숫자는 다시 그리지 않는다 */
export function getYearMonths(yearKey: DateKey, todayKey: DateKey): YearMonth[] {
  return range(MONTHS_PER_YEAR).map((monthIndex) => {
    const monthKey = addMonthsToDateKey(yearKey, monthIndex);
    const leadingCellCount = getDaysSinceCalendarWeekStart(getDayOfWeek(monthKey));

    return {
      monthKey,
      period: getPeriod(monthKey, getMonthStartDateKey(todayKey)),
      days: range(getDaysInDateKeyMonth(monthKey)).map((dayIndex) => {
        const dateKey = addDaysToDateKey(monthKey, dayIndex);
        return {
          dateKey,
          dayNumber: dayIndex + 1,
          cellIndex: leadingCellCount + dayIndex,
          period: getPeriod(dateKey, todayKey),
        };
      }),
    };
  });
}
