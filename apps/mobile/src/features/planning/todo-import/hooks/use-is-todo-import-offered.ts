import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import {
  selectHasListedTodo,
  selectHasTodo,
  useGetTodoOverviewQueryOptions,
  useGetTodosByDateQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { useTrackView } from '@src/shared/analytics';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { getOsPermissionAccess } from '@src/shared/utils/get-os-permission-access';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { type TodoImportOffer, TodoImportOfferPolicy } from '../domains/todo-import-offer.model';
import { useGetCalendarPermissionQueryOptions } from '../queries/todo-import-source.queries';
import { todoImportFeedEntryStoredValue } from '../schemas/todo-import-feed-entry-storage.schema';

interface UseIsTodoImportOfferedOptions {
  /** 앞 차례의 안내가 없다고 정해졌다. 그 전에는 묻지 않고 답도 null이다 */
  isEnabled: boolean;
}

/**
 * 할 일이 하나도 없는 계정에 캘린더 가져오기를 권한다. 정하는 동안은 null이고, 읽지 못하면 권하지 않는다.
 * 할 일이 생겼다 되돌아가 다시 보여도 한 번만 세도록, 붙었다 떨어지는 안내가 아니라 여기서 센다
 */
export function useIsTodoImportOffered({
  isEnabled,
}: UseIsTodoImportOfferedOptions): boolean | null {
  const accountId = useMyAccountId();
  const todayKey = useTodayKey();
  const [closedReason, setClosedReason] = useStoredValue(todoImportFeedEntryStoredValue, accountId);
  const permissionQuery = useQuery({
    ...useGetCalendarPermissionQueryOptions(),
    enabled: isEnabled,
    throwOnError: false,
  });
  // 오늘 목록은 앞 차례의 알림 안내가 이미 읽어 더 받지 않는다
  const todayTodoQuery = useQuery({
    ...useGetTodosByDateQueryOptions({ date: todayKey }),
    enabled: isEnabled,
    throwOnError: false,
    select: selectHasListedTodo,
  });

  const permission = permissionQuery.data;
  const hasTodayTodo = todayTodoQuery.data;
  // 서버 기록을 물을지는 기록 없이 정해진다
  const offerBeforeRecord: TodoImportOffer | null =
    isEnabled && accountId != null && permission != null && hasTodayTodo != null
      ? {
          closedReason,
          calendarAccess: getOsPermissionAccess(permission),
          hasTodayTodo,
          hasTodoRecord: null,
        }
      : null;
  const shouldAskTodoRecord =
    offerBeforeRecord != null && TodoImportOfferPolicy.shouldAskTodoRecord(offerBeforeRecord);
  const { data: hasTodoRecord = null, isFetched: hasAskedTodoRecord } = useQuery({
    ...useGetTodoOverviewQueryOptions(),
    enabled: shouldAskTodoRecord,
    select: selectHasTodo,
  });

  const offer = offerBeforeRecord == null ? null : { ...offerBeforeRecord, hasTodoRecord };
  const isOffered = offer != null && TodoImportOfferPolicy.isOffered(offer);
  const shouldRememberHasTodo = offer != null && TodoImportOfferPolicy.shouldRememberHasTodo(offer);

  // 서버 답을 기기 저장소에 남겨 할 일이 있는 계정은 피드를 다시 열어도 할 일 기록을 묻지 않는다
  useEffect(() => {
    if (shouldRememberHasTodo) {
      setClosedReason('hasTodo');
    }
  }, [shouldRememberHasTodo, setClosedReason]);

  useTrackView(
    isOffered
      ? { key: 'feed_card', event: ['todo_import_entry_shown', { source: 'feed_card' }] }
      : null,
  );

  const isSettled =
    accountId != null &&
    permissionQuery.isFetched &&
    todayTodoQuery.isFetched &&
    (hasAskedTodoRecord || !shouldAskTodoRecord);

  return isEnabled && isSettled ? isOffered : null;
}
