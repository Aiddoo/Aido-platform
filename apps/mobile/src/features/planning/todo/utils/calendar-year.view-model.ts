import { MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  type DateKey,
  getDayOfWeek,
  getDaysInDateKeyMonth,
  getMonthStartDateKey,
} from '@src/shared/date/date-key';
import { getDaysSinceCalendarWeekStart } from '@src/shared/date/week-start';
import { range } from 'es-toolkit';

import { type CompletionsByDate, DailyCompletionPolicy } from '../domains/daily-completion.model';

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

export function getCompleteDayCount(month: YearMonth, completions: CompletionsByDate): number {
  return month.days.filter(({ dateKey }) => completions[dateKey]?.isComplete).length;
}

export interface YearDayMark {
  monthIndex: number;
  cellIndex: number;
  color: string;
  isComplete: boolean;
}

/**
 * 할 일이 있던 지난날의 표시. 칸이 작아 그날 할 일이 가장 많은 카테고리 색 하나로 줄인다.
 * 오늘은 원으로, 앞날은 숫자만 그려 표시가 없다
 */
export function getYearDayMarks(
  months: readonly YearMonth[],
  completions: CompletionsByDate,
): YearDayMark[] {
  return months.flatMap(({ days }, monthIndex) =>
    days.flatMap(({ dateKey, cellIndex, period }) => {
      const completion = completions[dateKey];
      const category =
        completion == null ? null : DailyCompletionPolicy.findLargestCategory(completion);
      if (period !== 'past' || completion == null || category == null) {
        return [];
      }
      return [{ monthIndex, cellIndex, color: category.color, isComplete: completion.isComplete }];
    }),
  );
}
