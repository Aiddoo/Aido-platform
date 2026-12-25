import {
  getDayOfMonth,
  getDayOfWeek,
  getMonthCalendarWeekStartDateKeys,
  getWeekDateKeys,
  isSameMonthDateKey,
  type DateKey,
} from '@src/shared/date/date-key';
import { type DateFormatContext, formatDateKeyLabel } from '@src/shared/date/format/date-format';

/** 달력 한 칸. 쪽(주·달)과 언어가 같으면 다시 만들지 않아, 칸은 Intl·날짜 계산 없이 그린다 */
export interface CalendarDayCell {
  dateKey: DateKey;
  dayNumber: string;
  /** 읽어 줄 날짜 */
  label: string;
  /** 0=일 … 6=토 */
  dayOfWeek: number;
  /** 보고 있는 달 밖의 칸. 주 보기는 늘 false다 */
  isOutsideMonth: boolean;
}

function toCalendarDayCell(
  dateKey: DateKey,
  monthKey: DateKey | null,
  context: DateFormatContext,
): CalendarDayCell {
  return {
    dateKey,
    dayNumber: String(getDayOfMonth(dateKey)),
    label: formatDateKeyLabel(dateKey, 'fullDate', context),
    dayOfWeek: getDayOfWeek(dateKey),
    isOutsideMonth: monthKey != null && !isSameMonthDateKey(dateKey, monthKey),
  };
}

/** 그 달이 걸친 주만 준다. 4주에서 6주다 */
export function getMonthWeeks(monthKey: DateKey, context: DateFormatContext): CalendarDayCell[][] {
  return getMonthCalendarWeekStartDateKeys(monthKey).map((weekStartKey) =>
    getWeekDateKeys(weekStartKey).map((dateKey) => toCalendarDayCell(dateKey, monthKey, context)),
  );
}

export function getWeekCells(weekStartKey: DateKey, context: DateFormatContext): CalendarDayCell[] {
  return getWeekDateKeys(weekStartKey).map((dateKey) => toCalendarDayCell(dateKey, null, context));
}
