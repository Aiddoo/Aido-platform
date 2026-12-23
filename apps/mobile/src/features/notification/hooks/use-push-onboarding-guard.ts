import { usePushOnboardingGuardStore } from '@src/bootstrap/providers/di-context';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useNow } from '@src/shared/hooks/use-now';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';

import { PUSH_ASK_MOMENT } from '../constants/notification.constants';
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
  // 앱 화면 묶음의 guard라 분마다 다시 그리지 않는다. 가입 창이 끝나는 순간에 한 번만 다시 읽는다
  const now = useNow({
    until: me == null ? null : getOnboardingWindowEndsAt(me.createdAt),
  });

  if (!isAuthenticated || me == null) {
    return 'pending';
  }
  if (permission == null) {
    // 읽지 못한 뒤 다른 화면이 다시 읽는 동안 isError가 풀려도 닫힌 채로 둔다
    return hasReadPermission ? 'closed' : 'pending';
  }

  const askMoment = PushPermissionPolicy.findAskMoment(permission, {
    surface: 'onboarding',
    signedUpAt: me.createdAt,
    prompt: { deferredAt },
    now,
  });
  return askMoment === PUSH_ASK_MOMENT.ONBOARDING_SCREEN ? 'open' : 'closed';
}
