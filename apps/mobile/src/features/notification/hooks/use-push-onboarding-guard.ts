import { usePushOnboardingGuardStore } from '@src/bootstrap/providers/di-context';
import { activationProgressStoredValue } from '@src/features/device/activation/schemas/activation-progress-storage.schema';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import {
  selectHasTodo,
  useGetTodoOverviewQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { toDateKey } from '@src/shared/date/zoned';
import { useNow } from '@src/shared/hooks/use-now';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { match } from 'ts-pattern';

import { getOnboardingWindowEndsAt, PushPermissionPolicy } from '../domains/push-permission.model';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { pushPermissionDeferredAtStoredValue } from '../schemas/push-permission-deferred-at-storage.schema';
import type { PushOnboardingGuardState } from '../stores/push-onboarding-guard.store';

/** 판정은 여기 한 곳에서 하고, 그려진 뒤에야 피드가 화면을 열 수 있게 알린다 */
export function useMarkPushOnboardingGuardRendered(): boolean {
  const guardStore = usePushOnboardingGuardStore();
  const state = usePushOnboardingDueState();

  useEffect(() => {
    guardStore.markRendered(state);
    return () => guardStore.clear();
  }, [guardStore, state]);

  return state === 'open';
}

/** 알림 화면은 `open`일 때 열어야 guard에 막혀 되돌아가지 않고, 다른 자동 화면은 `closed`일 때 열어야 겹치지 않는다 */
export function usePushOnboardingGuardState(): PushOnboardingGuardState {
  const guardStore = usePushOnboardingGuardStore();

  return useSyncExternalStore(guardStore.subscribe, guardStore.getSnapshot);
}

/** 내 정보나 OS 권한을 모르면 `pending`이라 띄우지 않고, 권한을 읽지 못하면 알림 화면도 띄울 수 없어 닫는다 */
function usePushOnboardingDueState(): PushOnboardingGuardState {
  const isAuthenticated = useAuthStatus() === 'authenticated';
  const { data: me } = useQuery({ ...useGetMeQueryOptions(), enabled: isAuthenticated });
  const { data: permission, isFetched: hasReadPermission } = useQuery({
    ...useGetPushPermissionQueryOptions(),
    enabled: isAuthenticated,
  });
  const [deferredAt] = useStoredValue(pushPermissionDeferredAtStoredValue, me?.id);
  // 할 일을 만드는 모든 길(작성 창, 말하기, 제안)이 시작 체크리스트에 남기는 첫 기록을 함께 읽는다
  const [{ todoCreatedAt: firstTodoCreatedAt }] = useStoredValue(
    activationProgressStoredValue,
    me?.id,
  );
  const { currentLocalDateKey: today, currentTimezone } = useLocalDate();
  // 앱 화면 묶음의 guard라 분마다 다시 그리지 않는다. 첫 할 일 뒤의 창이 끝나는 순간에 한 번만 다시 읽는다
  const now = useNow({
    until: firstTodoCreatedAt == null ? null : getOnboardingWindowEndsAt(firstTodoCreatedAt),
  });
  const timing =
    me == null || permission == null
      ? null
      : PushPermissionPolicy.getOnboardingTiming(permission, {
          firstTodoCreatedAt,
          deferredAt,
          signedUpDate: toDateKey(me.createdAt, currentTimezone),
          today,
          now,
        });
  // 할 일 없이 다른 날 다시 온 사람만 서버에 묻는다
  const { data: hasTodo, isLoading: isCheckingTodo } = useQuery({
    ...useGetTodoOverviewQueryOptions(),
    select: selectHasTodo,
    enabled: isAuthenticated && timing === 'if-no-todo',
  });

  if (!isAuthenticated || me == null) {
    return 'pending';
  }
  if (timing == null) {
    // 읽지 못한 뒤 다른 화면이 다시 읽는 동안 isError가 풀려도 닫힌 채로 둔다
    return hasReadPermission ? 'closed' : 'pending';
  }

  return match(timing)
    .returnType<PushOnboardingGuardState>()
    .with('now', () => 'open')
    .with('not-now', () => 'closed')
    .with('if-no-todo', () => {
      if (isCheckingTodo) {
        return 'pending';
      }
      // 할 일이 있는지 읽지 못했으면 묻지 않는다. 다음에 다시 왔을 때 또 본다
      return hasTodo === false ? 'open' : 'closed';
    })
    .exhaustive();
}
