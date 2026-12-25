import { addMonthsToDateKey, diffDateKeysInMonths } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { type ReactNode, useState } from 'react';

import { useFeedDateKey } from '../../hooks/use-feed-params';
import { getCalendarPageKey } from '../../utils/calendar-grid.view-model';
import { clampCalendarPage } from '../../utils/calendar-pager.geometry';
import type { CalendarPageProps } from './calendar-grid';
import { CALENDAR_CENTER_PAGE, CALENDAR_TOTAL_PAGES, CalendarPager } from './calendar-pager';

interface CalendarMonthPagerProps {
  pageWidth: number;
  children: (page: CalendarPageProps) => ReactNode;
}

export function CalendarMonthPager({ pageWidth, children }: CalendarMonthPagerProps) {
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const todayKey = useTodayKey();
  // 처음 연 날의 달을 가운데 쪽으로 고정한다. 이후 날짜를 골라도 바뀌지 않는다
  const [baseMonthKey] = useState(() => getCalendarPageKey('month', selectedDateKey));

  const getMonthKeyAtPage = (page: number) =>
    addMonthsToDateKey(baseMonthKey, page - CALENDAR_CENTER_PAGE);

  // 달만 옮기고 일은 고른 날의 일을 쓴다. 그 달에 없는 일은 마지막 날이다
  const handleChange = (page: number) =>
    setSelectedDateKey(
      addMonthsToDateKey(
        selectedDateKey,
        diffDateKeysInMonths(selectedDateKey, getMonthKeyAtPage(page)),
      ),
    );

  return (
    <CalendarPager
      value={clampCalendarPage(
        diffDateKeysInMonths(baseMonthKey, selectedDateKey) + CALENDAR_CENTER_PAGE,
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
          selectedDateKey,
          todayKey,
          isShown,
          onSelect: setSelectedDateKey,
        })
      }
    </CalendarPager>
  );
}
