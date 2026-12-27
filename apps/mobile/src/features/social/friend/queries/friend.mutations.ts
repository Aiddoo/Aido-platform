import { useFriendApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { isLimitedFeatureError } from '@src/features/billing/subscription/domains/entitlement.error';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { useTrack } from '@src/shared/analytics';
import { t } from '@src/shared/i18n';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import type { ReorderFriendInput } from '../schemas/friend-request.schema';
import {
  cancelFriendList,
  getCachedFriendList,
  invalidateFriendList,
  invalidateFriends,
  invalidateFriendSearches,
  invalidateReceivedFriendRequests,
  invalidateSentFriendRequests,
  patchSearchedUser,
  setFriendListInCache,
  settleFriendReorder,
} from './friend-cache';
import { FRIEND_MUTATION_KEYS } from './friend-mutation-keys';
import { findFriendPlacement, withFriendRemoved, withFriendRestored } from './friend-pages-cache';

export function useAcceptRequestMutationOptions() {
  const friendApi = useFriendApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: FRIEND_MUTATION_KEYS.acceptRequest(),
    // 오프라인에 멈춘 채 나중에 실행되지 않게 바로 실패해 안내한다
    networkMode: 'always',
    mutationFn: async (userId: string) => {
      const result = await friendApi.acceptRequest(userId);
      return unwrap(result);
    },
    onSuccess: () => {
      toast.success(t('friend:toasts.requestAccepted'));
      trackEvent('friend_request_accepted');
    },
    // 친구 수가 한도(FRIEND)를 써 남은 횟수도 다시 받고, 행이 사라질 때까지 버튼을 꺼 둬 요청이 또 가지 않게 한다
    onSettled: () =>
      Promise.all([invalidateEntitlements(queryClient), invalidateFriends(queryClient)]),
    meta: { errorFeedback: { feature: 'friend' } },
  });
}

export function useCancelRequestMutationOptions() {
  const friendApi = useFriendApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();

  return mutationOptions({
    mutationKey: FRIEND_MUTATION_KEYS.cancelRequest(),
    // 오프라인에 멈춘 채 나중에 실행되지 않게 바로 실패해 안내한다
    networkMode: 'always',
    mutationFn: async (userId: string) => {
      const result = await friendApi.cancelRequest(userId);
      return unwrap(result);
    },
    onSuccess: (_data, userId) => {
      patchSearchedUser(queryClient, (user) => user.id === userId, { isRequestPending: false });
      trackEvent('friend_request_cancelled');
    },
    // 화면에 머무는 목록이라 행이 사라질 때까지 버튼을 꺼 둔다. 다시 눌러 요청이 또 가지 않게 한다
    onSettled: () => invalidateSentFriendRequests(queryClient),
    meta: { errorFeedback: { feature: 'friend' } },
  });
}

export function useRejectRequestMutationOptions() {
  const friendApi = useFriendApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: FRIEND_MUTATION_KEYS.rejectRequest(),
    // 오프라인에 멈춘 채 나중에 실행되지 않게 바로 실패해 안내한다
    networkMode: 'always',
    mutationFn: async (userId: string) => {
      const result = await friendApi.rejectRequest(userId);
      return unwrap(result);
    },
    onSuccess: () => {
      toast.success(t('friend:toasts.requestRejected'));
      trackEvent('friend_request_rejected');
    },
    // 화면에 머무는 목록이라 행이 사라질 때까지 버튼을 꺼 둔다. 다시 눌러 요청이 또 가지 않게 한다
    onSettled: () => invalidateReceivedFriendRequests(queryClient),
    meta: { errorFeedback: { feature: 'friend' } },
  });
}

export function useRemoveFriendMutationOptions() {
  const friendApi = useFriendApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();

  return mutationOptions({
    // 삭제 중에는 확인 시트가 진행 중으로 남는다. 오프라인에 멈춰 두면 행이 빠진 채 연결될 때까지 남으니 바로 실패해 되돌린다
    networkMode: 'always',
    mutationKey: FRIEND_MUTATION_KEYS.writes(),
    mutationFn: async (userId: string) => {
      const result = await friendApi.removeFriend(userId);
      return unwrap(result);
    },
    onMutate: async (userId) => {
      await cancelFriendList(queryClient);
      const cachedFriends = getCachedFriendList(queryClient);
      const placement = cachedFriends == null ? null : findFriendPlacement(cachedFriends, userId);
      setFriendListInCache(queryClient, (pages) => withFriendRemoved(pages, userId));
      return { placement };
    },
    onSuccess: () => {
      trackEvent('friend_removed');
    },
    // 목록을 통째로 되돌리면 함께 지우는 다른 친구가 돌아온다. 이 친구만 원래 자리에 되돌린다
    onError: (_error, _userId, context) => {
      const placement = context?.placement;
      if (placement != null) {
        setFriendListInCache(queryClient, (pages) => withFriendRestored(pages, placement));
      }
    },
    // 목록은 앞 지우기 뒤에 다시 받으면 아직 지우는 중인 친구가 돌아오므로 마지막 지우기가 받는다
    onSettled: () => {
      invalidateEntitlements(queryClient);
      if (isLastMutation(queryClient, FRIEND_MUTATION_KEYS.writes())) {
        invalidateFriendList(queryClient);
        invalidateFriendSearches(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'friend' } },
  });
}

interface ReorderFriendVariables {
  followId: string;
  input: ReorderFriendInput;
}

export function useReorderFriendMutationOptions() {
  const friendApi = useFriendApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();

  return mutationOptions({
    mutationKey: FRIEND_MUTATION_KEYS.reorderFriend(),
    // 순서를 저장하는 동안 끌기가 막힌다. 오프라인에 멈춰 두면 연결될 때까지 막히니 바로 실패해 제자리로 돌린다
    networkMode: 'always',
    mutationFn: async ({ followId, input }: ReorderFriendVariables) => {
      const result = await friendApi.reorderFriend(followId, input);
      return unwrap(result);
    },
    onSuccess: () => {
      trackEvent('friend_reordered');
    },
    // 성공하면 서버 순서로, 실패하면 끌기 전 순서로 맞춘다
    onSettled: () => settleFriendReorder(queryClient),
    meta: { errorFeedback: { feature: 'friend' } },
  });
}

/** 한도(FOLLOW_0909)에 막힌 실패는 부른 쪽이 `useFriendLimitPrompt`로 한도 안내를 띄운다 */
export function useSendRequestByTagMutationOptions() {
  const friendApi = useFriendApi();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: FRIEND_MUTATION_KEYS.sendRequestByTag(),
    // 저장 후 떠나는 폼이라 오프라인에서도 멈춰 기다리지 않고 바로 실패해 입력값을 남긴 채 안내한다
    networkMode: 'always',
    mutationFn: async (userTag: string) => {
      const result = await friendApi.sendRequestByTag(userTag);
      return unwrap(result);
    },
    onSuccess: (result, userTag) => {
      patchSearchedUser(
        queryClient,
        (user) => user.userTag === userTag,
        result.isAutoAccepted
          ? { isFriend: true, isRequestPending: false }
          : { isRequestPending: true },
      );
      trackEvent('friend_request_sent');
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'friend_search' });
      }
      toast.success(
        t(result.isAutoAccepted ? 'friend:toasts.requestAccepted' : 'friend:toasts.requestSent'),
      );
    },
    // 상대가 먼저 보낸 요청이 있어 바로 친구가 되면 받은 요청·친구 목록·한도까지 바뀐다
    onSettled: (result) => {
      invalidateSentFriendRequests(queryClient);
      if (result?.isAutoAccepted === true) {
        invalidateReceivedFriendRequests(queryClient);
        invalidateFriendList(queryClient);
        invalidateEntitlements(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'friend',
        fallbackKey: 'friend:toasts.requestFailed',
        isHandledByFeature: isLimitedFeatureError,
      },
    },
  });
}
