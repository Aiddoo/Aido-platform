import type { DateKey } from '@src/shared/date/date-key';
import { useStoredValue } from '@src/shared/storage/use-stored-value';

import { calendarViewModeStoredValue } from '../schemas/calendar-view-mode-storage.schema';
import type { CalendarView } from '../schemas/feed-params.schema';
import { useFeedYearView } from './use-feed-params';

/** 달력 보기. 주·월은 앱을 다시 켜도 남고, 한 해는 내 피드의 주소에만 있어 닫으면 보던 주나 월로 돌아간다 */
export function useCalendarView() {
  const [viewMode, setViewMode] = useStoredValue(calendarViewModeStoredValue);
  const [isYearView, { setIsYearView, closeYearAtMonth }] = useFeedYearView();
  const view: CalendarView = isYearView ? 'year' : viewMode;

  const setView = (next: CalendarView) => {
    if (next !== 'year') {
      setViewMode(next);
    }
    setIsYearView(next === 'year');
  };

  // 달을 눌렀는데 한 주만 보이면 어디인지 몰라, 주 보기를 쓰던 사람도 그 달 전체를 본다
  const openMonth = (monthKey: DateKey) => {
    setViewMode('month');
    closeYearAtMonth(monthKey);
  };

  const closeYear = () => setIsYearView(false);

  return [view, { setView, openMonth, closeYear }] as const;
}
