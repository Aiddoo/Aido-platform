import { useStoredValue } from '@src/shared/storage/use-stored-value';

import {
  type CalendarView,
  calendarViewModeStoredValue,
} from '../schemas/calendar-view-mode-storage.schema';
import { useFeedYearView } from './use-feed-params';

/** 달력 보기. 주·월은 앱을 다시 켜도 남고, 한 해는 내 피드의 주소에만 있어 닫으면 보던 주나 월로 돌아간다 */
export function useCalendarView() {
  const [viewMode, setViewMode] = useStoredValue(calendarViewModeStoredValue);
  const [isYearView, setIsYearView] = useFeedYearView();
  const view: CalendarView = isYearView ? 'year' : viewMode;

  const setView = (next: CalendarView) => {
    if (next !== 'year') {
      setViewMode(next);
    }
    setIsYearView(next === 'year');
  };

  const closeYear = () => setIsYearView(false);

  return [view, { setView, closeYear }] as const;
}
