import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useGetTodosByDateQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useTrackView } from '@src/shared/analytics';
import { toHHmm } from '@src/shared/date/zoned';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery } from '@tanstack/react-query';

import { isPromptSnoozed, PushPermissionPolicy } from '../domains/push-permission.model';
import { selectHasUpcomingTimedTodo } from '../queries/notification.queries';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { pushNoticeDismissedAtStoredValue } from '../schemas/push-notice-dismissed-at-storage.schema';

interface UseIsPushPermissionOfferedOptions {
  /** 앞 차례의 안내가 없다고 정해졌다. 그 전에는 묻지 않고 답도 null이다 */
  isEnabled: boolean;
}

/**
 * 알림을 거절했고 오늘 알림이 갈 할 일이 남았을 때만 피드에서 알림을 권한다. 정하는 동안은 null이고, 읽지 못하면 권하지 않는다.
 * 할 일 시각이 지나 숨었다 다음 할 일로 다시 보여도 같은 단계는 한 번만 세도록, 붙었다 떨어지는 안내가 아니라 여기서 센다
 */
export function useIsPushPermissionOffered({
  isEnabled,
}: UseIsPushPermissionOfferedOptions): boolean | null {
  const accountId = useMyAccountId();
  const todayKey = useTodayKey();
  const { timezone } = useDateFormatContext();
  const now = useMinuteNow();
  const [dismissedAt] = useStoredValue(pushNoticeDismissedAtStoredValue, accountId);
  const permissionQuery = useQuery({
    ...useGetPushPermissionQueryOptions(),
    enabled: isEnabled,
    throwOnError: false,
  });
  const upcomingQuery = useQuery({
    ...useGetTodosByDateQueryOptions({ date: todayKey }),
    enabled: isEnabled,
    throwOnError: false,
    select: selectHasUpcomingTimedTodo({
      dateKey: todayKey,
      time: toHHmm(now, timezone),
      timezone,
    }),
  });

  const permission = permissionQuery.data;
  const isSettled = accountId != null && permissionQuery.isFetched && upcomingQuery.isFetched;
  const isOffered =
    isEnabled &&
    isSettled &&
    permission != null &&
    PushPermissionPolicy.isDenied(permission) &&
    upcomingQuery.data === true &&
    !isPromptSnoozed(dismissedAt, now);
  const step = isOffered ? PushPermissionPolicy.getDeviceStep(permission) : null;

  useTrackView(
    step == null
      ? null
      : { key: step, event: ['push_permission_prompt_shown', { source: 'feed_card', step }] },
  );

  return isEnabled && isSettled ? isOffered : null;
}
