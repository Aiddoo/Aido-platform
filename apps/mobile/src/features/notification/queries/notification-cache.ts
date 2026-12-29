import { mapInfiniteItems, selectPageItems } from '@src/shared/query/cursor-page';
import { interruptQueries } from '@src/shared/query/interrupt-queries';
import { type InfiniteData, notifyManager, type QueryClient } from '@tanstack/react-query';
import { uniq } from 'es-toolkit';

import type { Notification, NotificationPage } from '../domains/notification.model';
import { NOTIFICATION_QUERY_KEYS } from './notification-query-keys';

type NotificationPages = InfiniteData<NotificationPage, number | undefined>;

export function resetNotificationLists(queryClient: QueryClient) {
  return queryClient.resetQueries({ queryKey: NOTIFICATION_QUERY_KEYS.lists() });
}

/** 읽음 처리 하나가 알림함에서 바꾼 것. 실패하면 이것만 되돌려 함께 진행 중인 다른 읽음은 남긴다 */
export interface NotificationReadChange {
  /** 이 처리가 읽음으로 바꾼, 목록에 안 읽음으로 있던 알림 */
  notificationIds: readonly number[];
  /** 안 읽은 수에서 뺀 만큼. 수를 몰랐으면 0 */
  readCount: number;
  /** 쓰기 전에 목록이 이미 낡았거나 받던 요청을 멈췄는지. 성공해도 목록을 다시 받아야 한다 */
  isListStale: boolean;
}

function withNotificationsPatched(
  pages: NotificationPages,
  isTarget: (notification: Notification) => boolean,
  patch: Pick<Notification, 'isRead'>,
): NotificationPages {
  return mapInfiniteItems(pages, (notification) =>
    isTarget(notification) ? { ...notification, ...patch } : notification,
  );
}

/** `notificationId`가 없으면 안 읽은 알림 전부 */
function getUnreadNotificationIds(pages: NotificationPages | undefined, notificationId?: number) {
  return selectPageItems(pages ?? { pages: [] })
    .filter(
      (notification) =>
        !notification.isRead && (notificationId == null || notification.id === notificationId),
    )
    .map((notification) => notification.id);
}

/** 알림이 없으면 안 읽은 알림 전부를 읽음으로 한다. 낙관적으로 읽음을 쓰지 않았으면(다른 세션) null */
export async function optimisticallyMarkNotificationsRead(
  queryClient: QueryClient,
  notificationId?: number,
  { shouldApply }: { shouldApply?: () => boolean } = {},
): Promise<NotificationReadChange | null> {
  const [interruptedLists] = await Promise.all([
    interruptQueries(queryClient, { queryKey: NOTIFICATION_QUERY_KEYS.lists() }),
    queryClient.cancelQueries({ queryKey: NOTIFICATION_QUERY_KEYS.unreadCount(), exact: true }),
  ]);
  if (shouldApply && !shouldApply()) {
    return null;
  }
  // 필터마다 목록이 여럿이라 접두사로 고르고, 키에 데이터 타입이 없어 TanStack 문서대로 제네릭으로 밝힌다
  const notificationIds = uniq(
    queryClient
      .getQueriesData<NotificationPages>({ queryKey: NOTIFICATION_QUERY_KEYS.lists() })
      .flatMap(([_queryKey, pages]) => getUnreadNotificationIds(pages, notificationId)),
  );
  const unreadCount = queryClient.getQueryData(NOTIFICATION_QUERY_KEYS.unreadCount());
  // 하나 읽기는 목록에 안 읽음으로 있을 때만 하나를 뺀다. 수를 아직 모르면 채우지 않고 서버 값을 기다린다
  const readCount =
    notificationId == null ? (unreadCount ?? 0) : Math.min(notificationIds.length, 1);

  notifyManager.batch(() => {
    queryClient.setQueriesData<NotificationPages>(
      { queryKey: NOTIFICATION_QUERY_KEYS.lists() },
      (pages) =>
        pages &&
        withNotificationsPatched(
          pages,
          (notification) => notificationIds.includes(notification.id),
          { isRead: true },
        ),
    );
    queryClient.setQueryData(NOTIFICATION_QUERY_KEYS.unreadCount(), (old) => {
      if (notificationId == null) {
        return 0;
      }
      return old == null ? old : Math.max(0, old - readCount);
    });
  });
  return { notificationIds, readCount, isListStale: interruptedLists.length > 0 };
}

/** 이 처리가 읽음으로 바꾼 알림만 지금 캐시에서 안 읽음으로 되돌리고 뺀 수만큼 더한다 */
export function revertNotificationsRead(queryClient: QueryClient, change: NotificationReadChange) {
  notifyManager.batch(() => {
    queryClient.setQueriesData<NotificationPages>(
      { queryKey: NOTIFICATION_QUERY_KEYS.lists() },
      (pages) =>
        pages &&
        withNotificationsPatched(
          pages,
          (notification) => change.notificationIds.includes(notification.id),
          { isRead: false },
        ),
    );
    queryClient.setQueryData(NOTIFICATION_QUERY_KEYS.unreadCount(), (old) =>
      old == null ? old : old + change.readCount,
    );
  });
}

/** 성공한 읽음은 목록에 이미 썼다. 다른 기기에서도 바뀌는 수만 늘 다시 받고, 목록은 서버와 어긋났을 수 있을 때만 받는다 */
export async function settleNotificationsRead(
  queryClient: QueryClient,
  { isListStale, isLastWrite }: { isListStale: boolean; isLastWrite: boolean },
) {
  if (isListStale) {
    // 겹친 읽음이 남았으면 표시만 한다. 뒤 읽음이 이 표시를 이어받아 마지막에 한 번 받는다
    await queryClient.invalidateQueries({
      queryKey: NOTIFICATION_QUERY_KEYS.lists(),
      refetchType: 'none',
    });
  }
  if (!isLastWrite) {
    return;
  }
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.unreadCount() }),
    queryClient.refetchQueries({
      queryKey: NOTIFICATION_QUERY_KEYS.lists(),
      type: 'active',
      predicate: ({ state }) => state.isInvalidated,
    }),
  ]);
}

/** 알림함(목록·안 읽은 수)만 다시 받는다. 권한은 `['device', 'push-permission']`이라 닿지 않는다 */
export function invalidateNotifications(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.lists() }),
    queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.unreadCount() }),
  ]);
}

/** 당겨서 새로고침. 화면에 붙은 알림함 조회만 다시 받는다 */
export function refreshNotifications(queryClient: QueryClient) {
  return Promise.all([
    queryClient.refetchQueries({ queryKey: NOTIFICATION_QUERY_KEYS.lists(), type: 'active' }),
    queryClient.refetchQueries({
      queryKey: NOTIFICATION_QUERY_KEYS.unreadCount(),
      type: 'active',
    }),
  ]);
}
