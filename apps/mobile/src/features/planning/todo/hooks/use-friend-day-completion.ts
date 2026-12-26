import type { DateKey } from '@src/shared/date/date-key';
import { useQuery } from '@tanstack/react-query';

import { useGetFriendDailyCompletionsQueryOptions } from '../queries/todo.queries';
import { getSelectedPageMonth } from '../utils/calendar-grid.view-model';
import { useCalendarView } from './use-calendar-view';
import type { DayCompletion } from './use-day-completion';

interface UseFriendDayCompletionOptions {
  /** 친구임을 확인한 사람. 확인하기 전에는 비워 묻지 않는다 */
  friendId: string | undefined;
}

/** 친구의 그날 완료 기록. 친구 달력이 받는 달과 같은 키라 요청이 늘지 않는다 */
export function useFriendDayCompletion(
  date: DateKey,
  { friendId }: UseFriendDayCompletionOptions,
): DayCompletion {
  const [view] = useCalendarView();
  const { data: completions } = useQuery({
    ...useGetFriendDailyCompletionsQueryOptions({
      friendUserId: friendId ?? '',
      month: getSelectedPageMonth(view === 'year' ? 'month' : view, date),
      range: { startDate: date, endDate: date },
    }),
    enabled: friendId != null,
  });

  return { completion: completions?.[date] ?? null, isLoaded: completions != null };
}
