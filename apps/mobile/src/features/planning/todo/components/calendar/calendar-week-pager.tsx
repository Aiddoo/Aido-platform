import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  diffDateKeysInCalendarWeeks,
  getDayOfWeek,
} from '@src/shared/date/date-key';
import { getDaysSinceCalendarWeekStart } from '@src/shared/date/week-start';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { type ComponentType, useState } from 'react';

import { useFeedDateKey } from '../../hooks/use-feed-params';
import { getCalendarPageKey } from '../../utils/calendar-grid.view-model';
import { clampCalendarPage } from '../../utils/calendar-pager.geometry';
import type { CalendarPageProps } from './calendar-grid';
import { CALENDAR_CENTER_PAGE, CALENDAR_TOTAL_PAGES, CalendarPager } from './calendar-pager';

interface CalendarWeekPagerProps {
  page: ComponentType<CalendarPageProps>;
  pageWidth: number;
}

export function CalendarWeekPager({ page: Page, pageWidth }: CalendarWeekPagerProps) {
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const todayKey = useTodayKey();
  // 처음 연 날의 주를 가운데 쪽으로 고정한다. 이후 날짜를 골라도 바뀌지 않는다
  const [baseWeekKey] = useState(() => getCalendarPageKey('week', selectedDateKey));

  const getWeekKeyAtPage = (page: number) =>
    addDaysToDateKey(baseWeekKey, (page - CALENDAR_CENTER_PAGE) * DAYS_PER_WEEK);

  // 주만 옮기고 요일은 고른 날의 요일을 쓴다
  const handleChange = (page: number) =>
    setSelectedDateKey(
      addDaysToDateKey(
        getWeekKeyAtPage(page),
        getDaysSinceCalendarWeekStart(getDayOfWeek(selectedDateKey)),
      ),
    );

  return (
    <CalendarPager
      value={clampCalendarPage(
        diffDateKeysInCalendarWeeks(baseWeekKey, selectedDateKey) + CALENDAR_CENTER_PAGE,
        CALENDAR_TOTAL_PAGES,
      )}
      pageWidth={pageWidth}
      onChange={handleChange}
    >
      {(page, isShown) => (
        <Page
          viewMode="week"
          pageKey={getWeekKeyAtPage(page)}
          pageWidth={pageWidth}
          selectedDateKey={selectedDateKey}
          todayKey={todayKey}
          isShown={isShown}
          onSelect={setSelectedDateKey}
        />
      )}
    </CalendarPager>
  );
}
