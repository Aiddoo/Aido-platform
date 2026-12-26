import { TODO_COMMENT_SORT, type TodoCommentSort } from '@aido/api/vocabulary';
import { useTodoCommentApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { useTrack } from '@src/shared/analytics';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { isTransientError } from '@src/shared/errors';
import { t } from '@src/shared/i18n';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { useAppToast } from '@src/shared/ui';
import { getExponentialBackoffMs } from '@src/shared/utils/get-exponential-backoff-ms';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';
import { pick } from 'es-toolkit';
import { match, P } from 'ts-pattern';

import {
  isTodoCommentRateLimitedError,
  isTodoCommentUnavailableError,
} from '../domains/todo-comment.error';
import { type TodoComment, TodoCommentPolicy } from '../domains/todo-comment.model';
import type {
  TodoCommentChainInput,
  TodoCommentUpdateInput,
} from '../schemas/todo-comment-request.schema';
import {
  addTodoCommentRepliesToCaches,
  fetchTodoCommentThreads,
  beginTodoCommentWrite,
  findCachedTodoComment,
  getTodoCommentPlacements,
  invalidateTodoCommentCount,
  getTodoCommentKeys,
  invalidateTodoCommentThreads,
  patchTodoCommentCaches,
  removeTodoCommentFromCaches,
  restoreTodoCommentToCaches,
  settleTodoCommentEdit,
  settleTodoCommentWrite,
} from './todo-comment-cache';
import { TODO_COMMENT_MUTATION_KEYS } from './todo-comment-mutation-keys';
import { useGetTodoCommentThreadsInfiniteQueryOptions } from './todo-comment.queries';

const MAX_RETRY_COUNT = 2;
const RETRY_BASE_DELAY_MS = 500;
const RETRY_MAX_DELAY_MS = SECOND_MS;
/** 글 고치기가 바꾸는 칸. 실패하면 이 칸만 되돌리고 성공하면 이 칸만 응답으로 쓴다 */
const EDITED_FIELDS = ['content', 'isEdited', 'editedAt'] as const;

interface CreateTodoCommentChainVariables {
  input: TodoCommentChainInput;
  /** 답글을 달 때 그 대상. 이미 지워졌으면 행을 캐시에서 뺀다 */
  target: TodoComment | null;
}

interface UpdateTodoCommentVariables {
  target: TodoComment;
  input: TodoCommentUpdateInput;
}

interface DeleteTodoCommentVariables {
  comment: TodoComment;
}

type TodoCommentLikeVia = 'button' | 'double_tap';

interface SetTodoCommentLikeVariables {
  isLiked: boolean;
  via: TodoCommentLikeVia;
}

/** 지워진 댓글과 연타 제한은 onError가 경고 토스트로 알려 전역 피드백에서 뺀다 */
function isWarnedTodoCommentError(error: unknown): boolean {
  return isTodoCommentUnavailableError(error) || isTodoCommentRateLimitedError(error);
}

/** 서버가 id와 순서를 정하므로 낙관적 행은 넣지 않고, 새 댓글은 정렬 자리를 몰라 묶음 목록만 다시 받는다 */
export function useCreateTodoCommentChainMutationOptions({ todoId }: { todoId: number }) {
  const todoCommentApi = useTodoCommentApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();
  const toast = useAppToast();

  return mutationOptions({
    // 오프라인에도 멈춰 기다리지 않고 바로 실패해 글자를 남긴 채 안내한다. 연결 뒤 몰래 보내지 않는다
    networkMode: 'always',
    mutationKey: TODO_COMMENT_MUTATION_KEYS.createCommentChain({ todoId }),
    retry: (failureCount, error) => failureCount < MAX_RETRY_COUNT && isTransientError(error),
    retryDelay: (attempt) =>
      getExponentialBackoffMs(attempt, { baseMs: RETRY_BASE_DELAY_MS, maxMs: RETRY_MAX_DELAY_MS }),
    mutationFn: async ({ input }: CreateTodoCommentChainVariables) =>
      unwrap(await todoCommentApi.createCommentChain(todoId, input)),
    onSuccess: async ({ comments }, { input }) => {
      const [first] = comments;
      trackEvent('todo_comment_created', {
        todo_id: todoId,
        is_reply: input.parentId != null,
        chain_size: comments.length,
      });

      await match(first)
        .with({ threadCommentId: P.string }, ({ threadCommentId }) => {
          addTodoCommentRepliesToCaches(queryClient, {
            todoId,
            threadCommentId,
            replies: comments,
          });
          return invalidateTodoCommentCount(queryClient, { todoId });
        })
        .otherwise(() =>
          Promise.all([
            invalidateTodoCommentThreads(queryClient, { todoId }),
            invalidateTodoCommentCount(queryClient, { todoId }),
          ]),
        );
    },
    // 응답만 끊겼으면 댓글은 이미 올라갔을 수 있어 실패해도 맞춘다. 쓴 글을 바로 다시 보낼 수 있게 기다리지 않는다
    onSettled: (_data, error) => {
      if (error != null) {
        invalidateTodoCommentThreads(queryClient, { todoId });
        invalidateTodoCommentCount(queryClient, { todoId });
      }
    },
    onError: (error, { target }) => {
      if (isTodoCommentUnavailableError(error)) {
        if (target == null) {
          toast.warning(t('todoComment:toasts.alreadyDeleted'));
          return;
        }
        removeTodoCommentFromCaches(queryClient, { todoId, comment: target });
        toast.warning(t('todoComment:toasts.replyTargetDeleted'));
        return;
      }
      if (isTodoCommentRateLimitedError(error)) {
        toast.warning(t('todoComment:toasts.throttled'));
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo_comment',
        fallbackKey: 'todoComment:toasts.writeFailed',
        isHandledByFeature: isWarnedTodoCommentError,
      },
    },
  });
}

export function useUpdateTodoCommentMutationOptions({ todoId }: { todoId: number }) {
  const todoCommentApi = useTodoCommentApi();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const { trackEvent } = useTrack();
  const mutationKey = TODO_COMMENT_MUTATION_KEYS.updateComment({ todoId });

  return mutationOptions({
    // 새 댓글과 같은 이유로 오프라인에서 멈추지 않는다
    networkMode: 'always',
    mutationKey,
    mutationFn: async ({ target, input }: UpdateTodoCommentVariables) =>
      unwrap(await todoCommentApi.updateComment(todoId, target.id, input)),
    onMutate: async ({ target, input }) => {
      const startedWithOthers = !isLastMutation(queryClient, mutationKey);
      const interruptedKeys = await beginTodoCommentWrite(queryClient, { todoId });
      const previous = findCachedTodoComment(queryClient, { todoId, commentId: target.id });
      patchTodoCommentCaches(queryClient, {
        todoId,
        commentId: target.id,
        transform: (comment) => TodoCommentPolicy.withContentEdited(comment, input.content),
      });
      return { previous, startedWithOthers, interruptedKeys };
    },
    onError: (error, { target }, context) => {
      if (isTodoCommentUnavailableError(error)) {
        removeTodoCommentFromCaches(queryClient, { todoId, comment: target });
        toast.warning(t('todoComment:toasts.alreadyDeleted'));
        return;
      }
      // 목록을 통째로 되돌리면 그사이 누른 하트·지운 댓글이 돌아온다. 이 댓글의 글만 되돌린다
      const previous = context?.previous;
      if (previous != null) {
        patchTodoCommentCaches(queryClient, {
          todoId,
          commentId: target.id,
          transform: (comment) => ({ ...comment, ...pick(previous, EDITED_FIELDS) }),
        });
      }
      if (isTodoCommentRateLimitedError(error)) {
        toast.warning(t('todoComment:toasts.throttled'));
      }
    },
    onSuccess: (updated, { target }, { startedWithOthers }) => {
      trackEvent('todo_comment_updated', {
        todo_id: todoId,
        is_reply: TodoCommentPolicy.isReply(target),
      });
      // 혼자 끝난 고치기는 응답을 바로 쓰고, 겹쳤으면 응답이 서버 처리 순서와 달라 다시 받는다
      settleTodoCommentEdit(queryClient, {
        todoId,
        startedWithOthers,
        // 하트 수처럼 함께 바뀌는 값은 그 뮤테이션이 맞추므로 글 칸만 응답으로 쓴다
        writeResponse: () =>
          patchTodoCommentCaches(queryClient, {
            todoId,
            commentId: updated.id,
            transform: (comment) => ({ ...comment, ...pick(updated, EDITED_FIELDS) }),
          }),
      });
    },
    onSettled: (_data, _error, _variables, context) => {
      settleTodoCommentWrite(queryClient, { todoId, staleKeys: context?.interruptedKeys ?? [] });
    },
    meta: {
      errorFeedback: {
        feature: 'todo_comment',
        fallbackKey: 'todoComment:toasts.updateFailed',
        isHandledByFeature: isWarnedTodoCommentError,
      },
    },
  });
}

/** 지우면 행을 먼저 빼고, 실패하면 그 댓글만 원래 자리에 되돌린다 */
export function useDeleteTodoCommentMutationOptions({ todoId }: { todoId: number }) {
  const todoCommentApi = useTodoCommentApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();
  const toast = useAppToast();
  const mutationKey = TODO_COMMENT_MUTATION_KEYS.deleteComment({ todoId });

  return mutationOptions({
    // 지우는 동안 확인 시트가 진행 중이다. 오프라인에 멈춰 두면 연결될 때까지 닫을 수 없으니 바로 실패해 되돌린다
    networkMode: 'always',
    mutationKey,
    mutationFn: async ({ comment }: DeleteTodoCommentVariables) =>
      unwrap(await todoCommentApi.deleteComment(todoId, comment.id)),
    onMutate: async ({ comment }) => {
      const interruptedKeys = await beginTodoCommentWrite(queryClient, { todoId });
      const placements = getTodoCommentPlacements(queryClient, { todoId, comment });
      removeTodoCommentFromCaches(queryClient, { todoId, comment });
      return { placements, interruptedKeys };
    },
    onError: (error, { comment }, context) => {
      // 이미 지워졌으면 뺀 채로 둔다
      if (isTodoCommentUnavailableError(error)) {
        toast.warning(t('todoComment:toasts.alreadyDeleted'));
        return;
      }
      if (context != null) {
        restoreTodoCommentToCaches(queryClient, { comment, placements: context.placements });
      }
      if (isTodoCommentRateLimitedError(error)) {
        toast.warning(t('todoComment:toasts.throttled'));
      }
    },
    onSuccess: (_commentId, { comment }) => {
      trackEvent('todo_comment_deleted', {
        todo_id: todoId,
        is_reply: TodoCommentPolicy.isReply(comment),
      });
    },
    // 행은 이미 빠져 확인 시트가 다시 받기를 기다리지 않는다. 댓글 수는 응답에 없어 마지막 지우기가 한 번 받는다
    onSettled: (_data, _error, _variables, context) => {
      settleTodoCommentWrite(queryClient, { todoId, staleKeys: context?.interruptedKeys ?? [] });
      if (isLastMutation(queryClient, mutationKey)) {
        invalidateTodoCommentCount(queryClient, { todoId });
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo_comment',
        fallbackKey: 'todoComment:toasts.deleteFailed',
        isHandledByFeature: isWarnedTodoCommentError,
      },
    },
  });
}

/** 같은 댓글의 연타는 scope로 차례대로 보낸다. 다른 댓글과 목록은 다시 받지 않는다 */
export function useSetTodoCommentLikeMutationOptions({
  todoId,
  commentId,
}: {
  todoId: number;
  commentId: string;
}) {
  const todoCommentApi = useTodoCommentApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();
  const toast = useAppToast();
  const mutationKey = TODO_COMMENT_MUTATION_KEYS.likeComment({ todoId, commentId });

  return mutationOptions({
    // 하트는 먼저 바뀌고 버튼이 잠기지 않는다. 오프라인이면 멈춰 두었다가 연결되면 같은 순서로 보낸다
    scope: { id: `todo-comment-like:${commentId}` },
    mutationKey,
    mutationFn: async ({ isLiked }: SetTodoCommentLikeVariables) =>
      unwrap(await todoCommentApi.setCommentLike(todoId, commentId, isLiked)),
    onMutate: async ({ isLiked }) => {
      const interruptedKeys = await beginTodoCommentWrite(queryClient, { todoId });
      const target = findCachedTodoComment(queryClient, { todoId, commentId });
      patchTodoCommentCaches(queryClient, {
        todoId,
        commentId,
        transform: (comment) => TodoCommentPolicy.withLiked(comment, isLiked),
      });
      return { target, interruptedKeys };
    },
    onError: (error, { isLiked }, context) => {
      if (isTodoCommentUnavailableError(error)) {
        if (context?.target != null) {
          removeTodoCommentFromCaches(queryClient, { todoId, comment: context.target });
        }
        toast.warning(t('todoComment:toasts.alreadyDeleted'));
        return;
      }
      // 뒤에 누른 하트가 기다리고 있으면 그 값이 사용자가 바란 마지막 상태라 그대로 둔다
      if (isLastMutation(queryClient, mutationKey)) {
        patchTodoCommentCaches(queryClient, {
          todoId,
          commentId,
          transform: (comment) => TodoCommentPolicy.withLiked(comment, !isLiked),
        });
      }
      if (isTodoCommentRateLimitedError(error)) {
        toast.warning(t('todoComment:toasts.throttled'));
      }
    },
    onSuccess: (result, { via }) => {
      trackEvent('todo_comment_liked', { todo_id: todoId, is_liked: result.isLiked, via });
      // 앞 응답을 쓰면 뒤에 누른 하트가 잠깐 되돌아 깜빡인다
      if (isLastMutation(queryClient, mutationKey)) {
        patchTodoCommentCaches(queryClient, {
          todoId,
          commentId: result.commentId,
          transform: (comment) => TodoCommentPolicy.withLikeResult(comment, result),
        });
      }
    },
    // 실패가 섞이면 하트 수가 서버와 다를 수 있다. 마지막 하트가 끝날 때 서버 값으로 맞춘다
    onSettled: (_result, error, _variables, context) => {
      settleTodoCommentWrite(queryClient, {
        todoId,
        staleKeys:
          error == null ? (context?.interruptedKeys ?? []) : getTodoCommentKeys({ todoId }),
      });
    },
    meta: {
      errorFeedback: {
        feature: 'todo_comment',
        fallbackKey: 'todoComment:toasts.likeFailed',
        isHandledByFeature: isWarnedTodoCommentError,
      },
    },
  });
}

/** 정렬을 바꾸기 전에 새 정렬의 첫 페이지를 받아 둔다. 진행 중 표시는 이 mutation의 isPending이다 */
export function usePrefetchTodoCommentThreadsMutationOptions({ todoId }: { todoId: number }) {
  const queryClient = useQueryClient();
  const latestOptions = useGetTodoCommentThreadsInfiniteQueryOptions({
    todoId,
    sort: TODO_COMMENT_SORT.LATEST,
    anchorCommentId: null,
  });
  const popularOptions = useGetTodoCommentThreadsInfiniteQueryOptions({
    todoId,
    sort: TODO_COMMENT_SORT.POPULAR,
    anchorCommentId: null,
  });

  return mutationOptions({
    mutationKey: TODO_COMMENT_MUTATION_KEYS.prefetchThreads({ todoId }),
    mutationFn: (sort: TodoCommentSort) =>
      fetchTodoCommentThreads(
        queryClient,
        sort === TODO_COMMENT_SORT.POPULAR ? popularOptions : latestOptions,
      ),
    // 미리 받지 못해도 정렬은 바꾸고 목록이 스스로 다시 받아 실패를 보인다
    meta: { errorFeedback: false },
  });
}
