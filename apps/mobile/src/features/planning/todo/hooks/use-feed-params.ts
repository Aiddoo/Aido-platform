import { type DateKey, isSameMonthDateKey } from '@src/shared/date/date-key';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useTodayKey } from '@src/shared/hooks/use-today-key';

import {
  CLEARED_TODO_SELECTION,
  feedParamsSchema,
  toFeedDateKey,
} from '../schemas/feed-params.schema';

/** 피드에서 고른 날짜 key. 오늘을 고르면 URL에서 `date`를 지워 자정이 지나면 새 오늘을 따라간다 */
export function useFeedDateKey() {
  const [{ date }, setParams] = useRouteParams(feedParamsSchema);
  const todayKey = useTodayKey();
  const setSelectedDateKey = (nextDateKey: DateKey) =>
    setParams({ date: nextDateKey === todayKey ? undefined : nextDateKey });

  return [toFeedDateKey(date, todayKey), setSelectedDateKey] as const;
}

/** 피드의 친구. 없으면 내 피드다. 친구를 바꾸면 날짜만 남기고 이전 피드의 할 일·요청·한 해 보기를 지운다 */
export function useFeedFriendId() {
  const [{ friendId }, setParams] = useRouteParams(feedParamsSchema);
  const selectFriend = (next: string | undefined) =>
    setParams({ ...CLEARED_TODO_SELECTION, friendId: next, action: undefined, view: undefined });

  return [friendId, selectFriend] as const;
}

/** 내 달력의 한 해 보기. 친구의 피드에는 없다 */
export function useFeedYearView() {
  const [{ view, friendId }, setParams] = useRouteParams(feedParamsSchema);
  const todayKey = useTodayKey();
  const isYearView = friendId == null && view === 'year';
  const setIsYearView = (next: boolean) => setParams({ view: next ? 'year' : undefined });
  /** 한 해를 닫고 그 달을 고른다. 이번 달은 날짜를 지워 오늘을 고른다. 남기면 자정이 지나도 새 오늘을 따라가지 않는다 */
  const closeYearAtMonth = (monthKey: DateKey) =>
    setParams({
      view: undefined,
      date: isSameMonthDateKey(monthKey, todayKey) ? undefined : monthKey,
    });

  return [isYearView, { setIsYearView, closeYearAtMonth }] as const;
}

/** 위젯·딥링크가 피드에 보낸 요청 */
export function useFeedAction() {
  const [{ action }, setParams] = useRouteParams(feedParamsSchema);
  const setAction = (next: typeof action) => setParams({ action: next });

  return [action, setAction] as const;
}

/** 펼친 화면의 옆 칸에 고른 할 일. 할 일이 바뀌면 댓글 위치·정렬을 버리고 같은 할 일은 그대로 둔다 */
export function useFeedSelectedTodoId() {
  const [{ todoId: selectedTodoId }, setParams] = useRouteParams(feedParamsSchema);
  const setSelectedTodoId = (todoId: number | undefined) => {
    if (todoId !== selectedTodoId) {
      setParams({ ...CLEARED_TODO_SELECTION, todoId });
    }
  };

  return [selectedTodoId, setSelectedTodoId] as const;
}
