import { DAYS_PER_WEEK, MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  getCalendarWeek,
  getMonthCalendarWeekStartDateKeys,
  getMonthStartDateKey,
  type DateKey,
} from '@src/shared/date/date-key';
import type { DateFormatContext } from '@src/shared/date/format/date-format';
import { match } from 'ts-pattern';

import {
  type DailyCompletionRange,
  getCompletionMonthRange,
  getCompletionMonthsCovering,
} from '../domains/daily-completion.model';
import type { CalendarViewMode } from '../schemas/calendar-view-mode-storage.schema';
import type { CalendarView } from '../schemas/feed-params.schema';
import { type CalendarDayCell, getMonthWeeks, getWeekCells } from './calendar-month.view-model';

/** 그날이 있는 쪽. 주 보기는 그 주의 일요일, 월 보기는 그 달 1일이 쪽의 이름이다 */
export function getCalendarPageKey(viewMode: CalendarViewMode, dateKey: DateKey): DateKey {
  return match(viewMode)
    .with('week', () => getCalendarWeek(dateKey).startDateKey)
    .with('month', () => getMonthStartDateKey(dateKey))
    .exhaustive();
}

/** 그 쪽에 보이는 날 */
export function getCalendarPageRange(
  viewMode: CalendarViewMode,
  pageKey: DateKey,
): DailyCompletionRange {
  return match(viewMode)
    .with('week', () => ({
      startDate: pageKey,
      endDate: getCalendarWeek(pageKey).endDateKey,
    }))
    .with('month', () => getCompletionMonthRange(pageKey))
    .exhaustive();
}

/** 그 쪽의 완료 기록을 받는 달. 주는 두 달에 걸쳐도 그 주를 덮는 한 달이라, 어느 날을 골라도 같고 위젯과 같은 키다 */
export function getCalendarPageMonth(viewMode: CalendarViewMode, pageKey: DateKey): DateKey {
  const [month] = getCompletionMonthsCovering(getCalendarPageRange(viewMode, pageKey));
  return month;
}

/** 보고 있는 쪽의 완료 기록을 받는 달. 옆 쪽보다 먼저 받고, 받지 못하면 알린다 */
export function getSelectedPageMonth(
  viewMode: CalendarViewMode,
  selectedDateKey: DateKey,
): DateKey {
  return getCalendarPageMonth(viewMode, getCalendarPageKey(viewMode, selectedDateKey));
}

export function getCalendarPageWeeks(
  viewMode: CalendarViewMode,
  pageKey: DateKey,
  context: DateFormatContext,
): CalendarDayCell[][] {
  return match(viewMode)
    .with('week', () => [getWeekCells(pageKey, context)])
    .with('month', () => getMonthWeeks(pageKey, context))
    .exhaustive();
}

export function getCalendarPageWeekCount(viewMode: CalendarViewMode, pageKey: DateKey): number {
  return match(viewMode)
    .with('week', () => 1)
    .with('month', () => getMonthCalendarWeekStartDateKeys(pageKey).length)
    .exhaustive();
}

interface ShiftCalendarDateInput {
  view: CalendarView;
  dateKey: DateKey;
  step: -1 | 1;
}

/** 주 보기는 그 주 일요일에서, 월 보기는 그 달 1일에서 한 칸 옮긴다. 한 해는 같은 날로 옮겨 되돌아오면 보던 날이다 */
export function shiftCalendarDateKey({ view, dateKey, step }: ShiftCalendarDateInput): DateKey {
  return match(view)
    .with('week', (viewMode) =>
      addDaysToDateKey(getCalendarPageKey(viewMode, dateKey), step * DAYS_PER_WEEK),
    )
    .with('month', (viewMode) => addMonthsToDateKey(getCalendarPageKey(viewMode, dateKey), step))
    .with('year', () => addMonthsToDateKey(dateKey, step * MONTHS_PER_YEAR))
    .exhaustive();
}
