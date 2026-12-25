import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  type DateKey,
  diffDateKeysInCalendarWeeks,
  getDayOfWeek,
} from '@src/shared/date/date-key';
import { getDaysSinceCalendarWeekStart } from '@src/shared/date/week-start';
import { type ReactNode, useState } from 'react';

import { getCalendarPageKey } from '../../utils/calendar-grid.view-model';
import { clampCalendarPage } from '../../utils/calendar-pager.geometry';
import type { CalendarGridPage } from './calendar-grid';
import { CALENDAR_CENTER_PAGE, CALENDAR_TOTAL_PAGES, CalendarPager } from './calendar-pager';

interface CalendarWeekPagerProps {
  value: DateKey;
  onChange: (value: DateKey) => void;
  pageWidth: number;
  children: (page: CalendarGridPage) => ReactNode;
}

export function CalendarWeekPager({
  value,
  onChange,
  pageWidth,
  children,
}: CalendarWeekPagerProps) {
  // 처음 연 날의 주를 가운데 쪽으로 고정한다. 이후 날짜를 골라도 바뀌지 않는다
  const [baseWeekKey] = useState(() => getCalendarPageKey('week', value));

  const getWeekKeyAtPage = (page: number) =>
    addDaysToDateKey(baseWeekKey, (page - CALENDAR_CENTER_PAGE) * DAYS_PER_WEEK);

  // 주만 옮기고 요일은 고른 날의 요일을 쓴다
  const handleChange = (page: number) =>
    onChange(
      addDaysToDateKey(getWeekKeyAtPage(page), getDaysSinceCalendarWeekStart(getDayOfWeek(value))),
    );

  return (
    <CalendarPager
      value={clampCalendarPage(
        diffDateKeysInCalendarWeeks(baseWeekKey, value) + CALENDAR_CENTER_PAGE,
        CALENDAR_TOTAL_PAGES,
      )}
      pageWidth={pageWidth}
      onChange={handleChange}
    >
      {(page, isShown) =>
        children({
          viewMode: 'week',
          pageKey: getWeekKeyAtPage(page),
          pageWidth,
          value,
          isShown,
          onChange,
        })
      }
    </CalendarPager>
  );
}
