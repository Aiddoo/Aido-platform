import { addMonthsToDateKey } from '@src/shared/date/date-key';
import { useQuery } from '@tanstack/react-query';

import { isFriendFeedUnavailableError } from '../../domains/todo.error';
import { useCalendarView } from '../../hooks/use-calendar-view';
import { useFeedDateKey, useFeedFriendId } from '../../hooks/use-feed-params';
import { useGetFriendDailyCompletionsQueryOptions } from '../../queries/todo.queries';
import {
  getCalendarPageMonth,
  getCalendarPageRange,
  getSelectedPageMonth,
} from '../../utils/calendar-grid.view-model';
import { Calendar } from './calendar';
import { CalendarGrid, type CalendarPageProps } from './calendar-grid';

/** 친구 피드의 달력. route의 친구는 더는 친구가 아닌 사람일 수 있어, 피드가 친구임을 확인한 뒤에만 그린다 */
export function FriendCalendar() {
  const [friendId] = useFeedFriendId();

  if (friendId == null) {
    return <Calendar />;
  }

  return <FriendCalendar.Contents friendId={friendId} />;
}

function FriendCalendarContents({ friendId }: { friendId: string }) {
  const [view] = useCalendarView();
  const [selectedDateKey] = useFeedDateKey();
  // 친구의 피드에는 한 해 보기가 없다
  const month = getSelectedPageMonth(view === 'year' ? 'month' : view, selectedDateKey);
  const { isSuccess, isError, error, refetch } = useQuery(
    useGetFriendDailyCompletionsQueryOptions({ friendUserId: friendId, month }),
  );
  // 앞뒤 달을 미리 받는 까닭과 때는 내 달력과 같다. 볼 수 없는 친구면 보고 있는 달 하나만 묻는다
  const neighborOptions = { enabled: isSuccess, notifyOnChangeProps: [] };
  useQuery({
    ...useGetFriendDailyCompletionsQueryOptions({
      friendUserId: friendId,
      month: addMonthsToDateKey(month, -1),
    }),
    ...neighborOptions,
  });
  useQuery({
    ...useGetFriendDailyCompletionsQueryOptions({
      friendUserId: friendId,
      month: addMonthsToDateKey(month, 1),
    }),
    ...neighborOptions,
  });
  // 친구가 끊어 볼 수 없게 된 상태는 다시 시도해도 같고, 아래 할 일 목록이 한 번만 안내한다
  const shouldOfferRetry = isError && !isFriendFeedUnavailableError(error);

  return (
    <Calendar
      page={FriendCalendar.Page}
      status={shouldOfferRetry ? <Calendar.Error onRetry={() => refetch()} /> : undefined}
    />
  );
}
FriendCalendar.Contents = FriendCalendarContents;

function FriendCalendarPage(props: CalendarPageProps) {
  const [friendId] = useFeedFriendId();

  if (friendId == null) {
    return <CalendarGrid {...props} />;
  }

  return <FriendCalendarPage.Contents friendId={friendId} {...props} />;
}
FriendCalendar.Page = FriendCalendarPage;

/** 내 달력의 쪽처럼 자기 날만 읽는다 */
function FriendCalendarPageContents({
  friendId: friendUserId,
  ...props
}: CalendarPageProps & { friendId: string }) {
  const { viewMode, pageKey, selectedDateKey } = props;
  const month = getCalendarPageMonth(viewMode, pageKey);
  const selectedMonth = getSelectedPageMonth(viewMode, selectedDateKey);
  const { isSuccess: isSelectedMonthLoaded } = useQuery(
    useGetFriendDailyCompletionsQueryOptions({ friendUserId, month: selectedMonth }),
  );
  const { data: completions } = useQuery({
    ...useGetFriendDailyCompletionsQueryOptions({
      friendUserId,
      month,
      range: getCalendarPageRange(viewMode, pageKey),
    }),
    enabled: month === selectedMonth || isSelectedMonthLoaded,
  });

  return <CalendarGrid {...props} completions={completions} />;
}
FriendCalendarPage.Contents = FriendCalendarPageContents;
