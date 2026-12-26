import { useHaptics, useTodoNudgeApi } from '@src/bootstrap/providers/di-context';
import { emitNotificationsChanged } from '@src/core/events/notifications-changed';
import { isLimitedFeatureError } from '@src/features/billing/subscription/domains/entitlement.error';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import {
  cancelFriendTodoLists,
  invalidateTodoDetails,
  setFriendTodoNudgeInCache,
  settleFriendTodoNudge,
} from '@src/features/planning/todo/queries/todo-cache';
import { useTrack } from '@src/shared/analytics';
import { createSentNudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import { unwrap } from '@src/shared/errors';
import { t } from '@src/shared/i18n';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import { isThanksTodoNotCompletedError } from '../domains/todo-nudge.error';
import type {
  CreateNudgeInput,
  CreateRemindNudgeInput,
  ReplyToNudgeInput,
  SendNudgeThanksInput,
} from '../schemas/nudge-request.schema';
import {
  cancelRemindNudgeLists,
  invalidateNudgeInteraction,
  invalidateNudgeInteractionLists,
  invalidateNudgeInteractions,
  invalidateRemindNudgeLists,
  setNudgeInteractionInCache,
  setRemindNudgeInCache,
} from './todo-nudge-cache';
import { TODO_NUDGE_MUTATION_KEYS } from './todo-nudge-mutation-keys';

export function useReplyToNudgeMutationOptions() {
  const todoNudgeApi = useTodoNudgeApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();

  return mutationOptions({
    mutationKey: TODO_NUDGE_MUTATION_KEYS.replyToNudge(),
    // 화면에 머물며 답장 버튼이 응답까지 꺼진다. 오프라인에 멈춰 두면 연결되는 순간 몰래 보내므로 바로 실패해 안내한다
    networkMode: 'always',
    mutationFn: async ({ nudgeId, input }: { nudgeId: number; input: ReplyToNudgeInput }) =>
      unwrap(await todoNudgeApi.replyToNudge(nudgeId, input)),
    onSuccess: (nudge, { input }) => {
      trackEvent('nudge_replied', { reply_kind: input.replyKind });
      setNudgeInteractionInCache(queryClient, nudge);
      emitNotificationsChanged();
    },
    // 이미 답했거나 사라진 콕이면 상세를 서버 값으로 맞춘다. 성공하면 방금 쓴 상세는 다시 받지 않는다
    onError: (_error, { nudgeId }) => {
      invalidateNudgeInteraction(queryClient, { nudgeId });
    },
    onSettled: () => invalidateNudgeInteractionLists(queryClient),
    meta: { errorFeedback: { feature: 'todo_nudge', fallbackKey: 'todo:toast.nudgeReplyFailed' } },
  });
}

export function useSendNudgeThanksMutationOptions() {
  const todoNudgeApi = useTodoNudgeApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();

  return mutationOptions({
    mutationKey: TODO_NUDGE_MUTATION_KEYS.sendNudgeThanks(),
    // 감사 버튼이 응답까지 돈다. 답장과 같은 이유로 오프라인에서 멈추지 않는다
    networkMode: 'always',
    mutationFn: async ({ todoId, input }: { todoId: number; input: SendNudgeThanksInput }) =>
      unwrap(await todoNudgeApi.sendThanks(todoId, input)),
    onSuccess: (recipientCount) => {
      if (recipientCount > 0) {
        trackEvent('nudge_thanks_sent', { recipient_count: recipientCount });
      }
      emitNotificationsChanged();
    },
    onError: (error, { todoId }) => {
      if (isThanksTodoNotCompletedError(error)) {
        invalidateTodoDetails(queryClient, { todoId });
      }
    },
    // 감사는 그 할 일에 온 콕 모두의 기록을 바꿔 답장·감사를 넓게 다시 받는다
    onSettled: () => invalidateNudgeInteractions(queryClient),
    meta: { errorFeedback: { feature: 'todo_nudge', fallbackKey: 'todo:toast.nudgeThanksFailed' } },
  });
}

export function useSendRemindNudgeMutationOptions() {
  const haptics = useHaptics();
  const todoNudgeApi = useTodoNudgeApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: TODO_NUDGE_MUTATION_KEYS.sendRemindNudge(),
    // 누른 자리에서 바로 체크로 바뀐다. 오프라인에 멈춰 두면 연결되는 순간 몰래 보내므로 바로 실패해 되돌린다
    networkMode: 'always',
    mutationFn: async (input: CreateRemindNudgeInput) =>
      unwrap(await todoNudgeApi.sendRemindNudge(input)),
    onMutate: async ({ receiverId }) => {
      await cancelRemindNudgeLists(queryClient);
      const previous = setRemindNudgeInCache(queryClient, {
        userId: receiverId,
        remindNudgeAvailability: createSentNudgeAvailability(),
      });
      return { previous };
    },
    onSuccess: () => {
      haptics.notify('success');
      toast.success(t('todo:toast.remindNudgeSent'));
      trackEvent('remind_nudge_sent');
    },
    // 목록을 통째로 되돌리면 함께 보낸 다른 친구의 상태가 돌아온다. 이 친구만 되돌린다
    onError: (_error, { receiverId }, context) => {
      if (context?.previous != null) {
        setRemindNudgeInCache(queryClient, {
          userId: receiverId,
          remindNudgeAvailability: context.previous,
        });
      }
    },
    // 다시 보낼 시각과 거절된 까닭(그사이 할 일이 생김)은 서버만 안다. 화면은 이미 바뀌어 다시 받기를 기다리지 않는다
    // 이어 보내는 중이면 서버가 뒤 콕을 처리하기 전의 목록이 보낸 상태를 되돌리므로 마지막 콕만 다시 받는다
    onSettled: () => {
      if (isLastMutation(queryClient, TODO_NUDGE_MUTATION_KEYS.sendRemindNudge())) {
        invalidateRemindNudgeLists(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'todo_nudge', fallbackKey: 'todo:toast.nudgeFailed' } },
  });
}

export function useSendTodoNudgeMutationOptions() {
  const haptics = useHaptics();
  const todoNudgeApi = useTodoNudgeApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  // 한도에 막힌 실패는 부른 시트가 한도 안내를 띄운다
  return mutationOptions({
    mutationKey: TODO_NUDGE_MUTATION_KEYS.sendTodoNudge(),
    networkMode: 'always',
    mutationFn: async (input: CreateNudgeInput) => unwrap(await todoNudgeApi.sendNudge(input)),
    onMutate: async ({ todoId }) => {
      await cancelFriendTodoLists(queryClient, { todoId });
      const previous = setFriendTodoNudgeInCache(queryClient, {
        todoId,
        nudgeAvailability: createSentNudgeAvailability(),
      });
      return { previous };
    },
    // 남은 횟수는 보낸 뒤에만 바뀐다. 한도에 막힌 실패는 한도 시트가 받은 한도로 스냅샷을 맞춘다
    onSuccess: () => {
      haptics.notify('success');
      invalidateEntitlements(queryClient);
      toast.success(t('todo:toast.nudgeSent'));
      trackEvent('nudge_sent');
    },
    onError: (_error, { todoId }, context) => {
      if (context?.previous != null) {
        setFriendTodoNudgeInCache(queryClient, { todoId, nudgeAvailability: context.previous });
      }
    },
    // 다시 보낼 시각과 거절된 까닭(친구가 끝냈거나 지움)은 서버만 안다. 할 일 상세의 콕 버튼도 서버가 준 permissions.canNudge다
    onSettled: (_data, _error, { todoId }) => {
      invalidateTodoDetails(queryClient, { todoId });
      settleFriendTodoNudge(queryClient, {
        todoId,
        isLastNudge: isLastMutation(queryClient, TODO_NUDGE_MUTATION_KEYS.sendTodoNudge()),
      });
    },
    meta: {
      errorFeedback: {
        feature: 'todo_nudge',
        fallbackKey: 'todo:toast.nudgeFailed',
        isHandledByFeature: isLimitedFeatureError,
      },
    },
  });
}
