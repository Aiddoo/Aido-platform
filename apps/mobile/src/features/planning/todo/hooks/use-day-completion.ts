import type { DateKey } from '@src/shared/date/date-key';
import { useQuery } from '@tanstack/react-query';

import type { DailyCompletionSummary } from '../domains/daily-completion.model';
import { useGetDailyCompletionsQueryOptions } from '../queries/todo.queries';
import { getSelectedPageMonth } from '../utils/calendar-grid.view-model';
import { useCalendarView } from './use-calendar-view';

export interface DayCompletion {
  /** 할 일이 없는 날과 아직 받지 못한 날은 null이다 */
  completion: DailyCompletionSummary | null;
  isLoaded: boolean;
}

interface UseDayCompletionOptions {
  /** 달력이 아직 받지 않은 달의 날이면 꺼서 묻지 않는다 */
  isEnabled?: boolean;
}

/** 그날의 완료 기록. 달력이 받는 달과 같은 키라 요청이 늘지 않는다 */
export function useDayCompletion(
  date: DateKey,
  { isEnabled = true }: UseDayCompletionOptions = {},
): DayCompletion {
  const [view] = useCalendarView();
  const { data: completions } = useQuery({
    ...useGetDailyCompletionsQueryOptions({
      month: getSelectedPageMonth(view === 'year' ? 'month' : view, date),
      range: { startDate: date, endDate: date },
    }),
    enabled: isEnabled,
  });

  return { completion: completions?.[date] ?? null, isLoaded: completions != null };
}
