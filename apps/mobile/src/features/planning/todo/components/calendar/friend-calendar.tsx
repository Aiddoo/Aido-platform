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
import { CalendarGrid, type CalendarGridPage } from './calendar-grid';

/** 친구 피드의 달력. route의 친구는 더는 친구가 아닌 사람일 수 있어, 피드가 친구임을 확인한 뒤에만 그린다 */
export function FriendCalendar() {
  const [friendId] = useFeedFriendId();

  if (friendId == null) {
    return <FriendCalendar.Empty />;
  }

  return <FriendCalendar.Contents friendId={friendId} />;
}

function FriendCalendarContents({ friendId }: { friendId: string }) {
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const [view, { setView }] = useCalendarView();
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
      value={selectedDateKey}
      onChange={setSelectedDateKey}
      view={view}
      onViewChange={setView}
      views={['week', 'month']}
      status={shouldOfferRetry ? <Calendar.Error onRetry={() => refetch()} /> : undefined}
    >
      {(page) => page.viewMode !== 'year' && <FriendCalendar.Page {...page} friendId={friendId} />}
    </Calendar>
  );
}
FriendCalendar.Contents = FriendCalendarContents;

interface FriendCalendarPageProps extends CalendarGridPage {
  friendId: string;
}

/** 내 달력의 쪽처럼 자기 날만 읽는다 */
function FriendCalendarPage({ friendId: friendUserId, ...page }: FriendCalendarPageProps) {
  const { viewMode, pageKey, value } = page;
  const month = getCalendarPageMonth(viewMode, pageKey);
  const selectedMonth = getSelectedPageMonth(viewMode, value);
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

  return <CalendarGrid {...page} completions={completions} />;
}
FriendCalendar.Page = FriendCalendarPage;

/** 표시 없는 달력. 친구인지 확인하는 동안이나 확인하지 못했을 때도 같은 자리에서 날짜를 고를 수 있다 */
function FriendCalendarEmpty() {
  const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
  const [view, { setView }] = useCalendarView();

  return (
    <Calendar
      value={selectedDateKey}
      onChange={setSelectedDateKey}
      view={view}
      onViewChange={setView}
      views={['week', 'month']}
    />
  );
}
FriendCalendar.Empty = FriendCalendarEmpty;
