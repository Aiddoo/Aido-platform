import { addMonthsToDateKey, type DateKey, diffDateKeysInMonths } from '@src/shared/date/date-key';
import { type ReactNode, useState } from 'react';

import { getCalendarPageKey } from '../../utils/calendar-grid.view-model';
import { clampCalendarPage } from '../../utils/calendar-pager.geometry';
import type { CalendarGridPage } from './calendar-grid';
import { CALENDAR_CENTER_PAGE, CALENDAR_TOTAL_PAGES, CalendarPager } from './calendar-pager';

interface CalendarMonthPagerProps {
  value: DateKey;
  onChange: (value: DateKey) => void;
  pageWidth: number;
  children: (page: CalendarGridPage) => ReactNode;
}

export function CalendarMonthPager({
  value,
  onChange,
  pageWidth,
  children,
}: CalendarMonthPagerProps) {
  // 처음 연 날의 달을 가운데 쪽으로 고정한다. 이후 날짜를 골라도 바뀌지 않는다
  const [baseMonthKey] = useState(() => getCalendarPageKey('month', value));

  const getMonthKeyAtPage = (page: number) =>
    addMonthsToDateKey(baseMonthKey, page - CALENDAR_CENTER_PAGE);

  // 달만 옮기고 일은 고른 날의 일을 쓴다. 그 달에 없는 일은 마지막 날이다
  const handleChange = (page: number) =>
    onChange(addMonthsToDateKey(value, diffDateKeysInMonths(value, getMonthKeyAtPage(page))));

  return (
    <CalendarPager
      value={clampCalendarPage(
        diffDateKeysInMonths(baseMonthKey, value) + CALENDAR_CENTER_PAGE,
        CALENDAR_TOTAL_PAGES,
      )}
      pageWidth={pageWidth}
      onChange={handleChange}
    >
      {(page, isShown) =>
        children({
          viewMode: 'month',
          pageKey: getMonthKeyAtPage(page),
          pageWidth,
          value,
          isShown,
          onChange,
        })
      }
    </CalendarPager>
  );
}
