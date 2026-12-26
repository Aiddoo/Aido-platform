import { invalidateTodoSummaries } from '@src/features/planning/todo/queries/todo-cache';
import { interruptQueries } from '@src/shared/query/interrupt-queries';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { patchQueriesData } from '@src/shared/query/patch-queries-data';
import type {
  DefaultError,
  InfiniteQueryExecuteOptions,
  QueryClient,
  QueryKey,
} from '@tanstack/react-query';

import type {
  TodoCommentReplyPage,
  TodoCommentThreadPage,
} from '../domains/todo-comment-thread.model';
import type { TodoComment } from '../domains/todo-comment.model';
import { TODO_COMMENT_MUTATION_KEYS } from './todo-comment-mutation-keys';
import {
  addRepliesToThreadPages,
  appendRepliesToReplyPages,
  findCommentInReplyPages,
  findCommentInThreadPages,
  findReplyPlacement,
  findThreadPlacement,
  patchCommentInReplyPages,
  patchCommentInThreadPages,
  removeCommentFromReplyPages,
  removeCommentFromThreadPages,
  restoreCommentInReplyPages,
  restoreCommentInThreadPages,
  type TodoCommentPageParam,
  type TodoCommentPlacement,
  type TodoCommentReplyPages,
  type TodoCommentThreadPlacement,
  type TodoCommentThreadPages,
  type TodoCommentTransform,
} from './todo-comment-pages-cache';
import { TODO_COMMENT_QUERY_KEYS } from './todo-comment-query-keys';

/** 조회 함수가 DI Api를 써서 `useGetTodoCommentThreadsInfiniteQueryOptions`가 만든다 */
type TodoCommentThreadsQueryOptions<TData> = InfiniteQueryExecuteOptions<
  TodoCommentThreadPage,
  DefaultError,
  TData,
  ReturnType<typeof TODO_COMMENT_QUERY_KEYS.threads>,
  TodoCommentPageParam
>;

/** 조회 함수가 DI Api를 써서 `useGetTodoCommentRepliesInfiniteQueryOptions`가 만든다 */
type TodoCommentRepliesQueryOptions<TData> = InfiniteQueryExecuteOptions<
  TodoCommentReplyPage,
  DefaultError,
  TData,
  ReturnType<typeof TODO_COMMENT_QUERY_KEYS.replies>,
  TodoCommentPageParam
>;

interface TodoCommentCacheInput {
  todoId: number;
}

/** 지운 댓글이 목록마다 있던 자리. 실패하면 그 댓글만 되돌린다 */
export interface TodoCommentPlacements {
  threads: ReadonlyArray<readonly [queryKey: QueryKey, placement: TodoCommentThreadPlacement]>;
  replies: ReadonlyArray<readonly [queryKey: QueryKey, placement: TodoCommentPlacement]>;
}

function threadQueries(todoId: number) {
  return { queryKey: TODO_COMMENT_QUERY_KEYS.threadLists({ todoId }) };
}

function replyQueries(todoId: number) {
  return { queryKey: TODO_COMMENT_QUERY_KEYS.replyLists({ todoId }) };
}

/**
 * 낙관적으로 쓰기 전에 부르고, 돌려준 키를 `settleTodoCommentWrite`에 넘긴다. 새 댓글 뒤 다시 받던 목록을 멈췄으면 그 댓글이
 * 아직 없다. 이미 받은 데이터가 있는 쿼리만 멈춘다. 첫 로드를 끊으면 idle로 되돌아가 다시 받지 않아 스켈레톤에 멈춘다
 */
export function beginTodoCommentWrite(
  queryClient: QueryClient,
  { todoId }: TodoCommentCacheInput,
): Promise<readonly QueryKey[]> {
  return interruptQueries(queryClient, {
    queryKey: TODO_COMMENT_QUERY_KEYS.todo({ todoId }),
    predicate: (query) => query.state.data != null,
  });
}

export function getTodoCommentPlacements(
  queryClient: QueryClient,
  { todoId, comment }: TodoCommentCacheInput & { comment: TodoComment },
): TodoCommentPlacements {
  return {
    threads: queryClient
      .getQueriesData<TodoCommentThreadPages>(threadQueries(todoId))
      .flatMap(([queryKey, data]) => {
        const placement = findThreadPlacement(data, comment);
        return placement == null ? [] : [[queryKey, placement] as const];
      }),
    replies: queryClient
      .getQueriesData<TodoCommentReplyPages>(replyQueries(todoId))
      .flatMap(([queryKey, data]) => {
        const placement = findReplyPlacement(data, comment.id);
        return placement == null ? [] : [[queryKey, placement] as const];
      }),
  };
}

/** 그 댓글 하나만 지운 자리에 되돌린다. 목록을 통째로 되돌리면 그사이 누른 하트·지운 다른 댓글이 사라진다 */
export function restoreTodoCommentToCaches(
  queryClient: QueryClient,
  { comment, placements }: { comment: TodoComment; placements: TodoCommentPlacements },
) {
  for (const [queryKey, placement] of placements.threads) {
    patchQueriesData<TodoCommentThreadPages>(queryClient, { queryKey, exact: true }, (data) =>
      restoreCommentInThreadPages(data, comment, placement),
    );
  }
  for (const [queryKey, placement] of placements.replies) {
    patchQueriesData<TodoCommentReplyPages>(queryClient, { queryKey, exact: true }, (data) =>
      restoreCommentInReplyPages(data, comment, placement),
    );
  }
}

export function findCachedTodoComment(
  queryClient: QueryClient,
  { todoId, commentId }: TodoCommentCacheInput & { commentId: string },
): TodoComment | null {
  const fromReplies = queryClient
    .getQueriesData<TodoCommentReplyPages>(replyQueries(todoId))
    .map(([_queryKey, data]) => findCommentInReplyPages(data, commentId))
    .find((comment) => comment != null);

  return (
    fromReplies ??
    queryClient
      .getQueriesData<TodoCommentThreadPages>(threadQueries(todoId))
      .map(([_queryKey, data]) => findCommentInThreadPages(data, commentId))
      .find((comment) => comment != null) ??
    null
  );
}

export function patchTodoCommentCaches(
  queryClient: QueryClient,
  {
    todoId,
    commentId,
    transform,
  }: TodoCommentCacheInput & { commentId: string; transform: TodoCommentTransform },
) {
  patchQueriesData<TodoCommentThreadPages>(queryClient, threadQueries(todoId), (data) =>
    patchCommentInThreadPages(data, commentId, transform),
  );
  patchQueriesData<TodoCommentReplyPages>(queryClient, replyQueries(todoId), (data) =>
    patchCommentInReplyPages(data, commentId, transform),
  );
}

interface SettleTodoCommentEditInput extends TodoCommentCacheInput {
  /** 이 고치기가 시작할 때 같은 할 일의 다른 고치기가 진행 중이었는지(`onMutate`에서 센다) */
  startedWithOthers: boolean;
  /** 혼자 끝난 마지막 고치기의 응답을 캐시에 쓴다 */
  writeResponse: () => void;
}

/** 댓글 목록을 낙관적으로 고치는 쓰기(고치기·지우기·하트)가 이것뿐인지. 새 댓글은 목록을 미리 고치지 않아 세지 않는다 */
function isLastOptimisticWrite(queryClient: QueryClient, { todoId }: TodoCommentCacheInput) {
  const writeCount =
    queryClient.isMutating({ mutationKey: TODO_COMMENT_MUTATION_KEYS.writes({ todoId }) }) +
    queryClient.isMutating({ mutationKey: TODO_COMMENT_MUTATION_KEYS.updateComment({ todoId }) });
  return writeCount === 1;
}

/** 낙관적 쓰기마다 `onSettled`에서 부른다. 다시 받을 목록에 낡음만 표시하고, 마지막 쓰기가 끝날 때 보이는 목록을 한 번 받는다 */
export async function settleTodoCommentWrite(
  queryClient: QueryClient,
  { todoId, staleKeys }: TodoCommentCacheInput & { staleKeys: readonly QueryKey[] },
) {
  // 콜백 안에서 먼저 센다. 표시를 기다리는 사이 이 쓰기가 빠지면 남은 쓰기를 마지막으로 잘못 본다
  const isLastWrite = isLastOptimisticWrite(queryClient, { todoId });
  await Promise.all(
    staleKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType: 'none' })),
  );
  if (!isLastWrite) {
    return;
  }
  await queryClient.refetchQueries({
    queryKey: TODO_COMMENT_QUERY_KEYS.todo({ todoId }),
    type: 'active',
    predicate: (query) => query.state.isInvalidated,
  });
}

/** 실패가 섞여 화면의 댓글이 서버와 다를 수 있을 때 다시 받을 키 */
export function getTodoCommentKeys({ todoId }: TodoCommentCacheInput): readonly QueryKey[] {
  return [TODO_COMMENT_QUERY_KEYS.todo({ todoId })];
}

/**
 * 글 고치기 응답을 반영한다. 응답이 오는 순서는 서버가 처리한 순서와 다를 수 있어 앞서 끝난 응답은 낡음만 표시하고,
 * 마지막 고치기가 겹쳤으면(시작할 때 다른 고치기가 있었거나 보이는 목록에 낡음 표시가 남음) 응답 대신 낡음을 표시해 `settleTodoCommentWrite`가 다시 받게 한다.
 * 댓글 하나가 정렬·위치별 묶음 목록과 답글 목록에 걸쳐 있어, 조회 하나를 맞추는 `settleOverlappingWrite`와 같은 갈래를
 * 이 할 일의 댓글 조회 전체에 건다. `onSuccess`에서 부른다
 */
export function settleTodoCommentEdit(
  queryClient: QueryClient,
  { todoId, startedWithOthers, writeResponse }: SettleTodoCommentEditInput,
): Promise<void> {
  const queryKey = TODO_COMMENT_QUERY_KEYS.todo({ todoId });
  const isLastEdit = isLastMutation(
    queryClient,
    TODO_COMMENT_MUTATION_KEYS.updateComment({ todoId }),
  );
  // 보지 않는 목록(다른 정렬)은 새 댓글 뒤에도 낡음으로 남아 있어 겹침의 표시로 읽지 않는다
  const hasStaleMark = queryClient
    .getQueryCache()
    .findAll({ queryKey, type: 'active' })
    .some((query) => query.state.isInvalidated);
  if (!isLastEdit || startedWithOthers || hasStaleMark) {
    return queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
  }
  writeResponse();
  return Promise.resolve();
}

export function removeTodoCommentFromCaches(
  queryClient: QueryClient,
  { todoId, comment }: TodoCommentCacheInput & { comment: TodoComment },
) {
  patchQueriesData<TodoCommentThreadPages>(queryClient, threadQueries(todoId), (data) =>
    removeCommentFromThreadPages(data, comment),
  );
  patchQueriesData<TodoCommentReplyPages>(queryClient, replyQueries(todoId), (data) =>
    removeCommentFromReplyPages(data, comment.id),
  );
}

/** 새 답글은 그 묶음의 답글 끝과 묶음 수에만 반영한다. 다른 묶음은 다시 받지 않는다 */
export function addTodoCommentRepliesToCaches(
  queryClient: QueryClient,
  {
    todoId,
    threadCommentId,
    replies,
  }: TodoCommentCacheInput & { threadCommentId: string; replies: readonly TodoComment[] },
) {
  patchQueriesData<TodoCommentThreadPages>(queryClient, threadQueries(todoId), (data) =>
    addRepliesToThreadPages(data, threadCommentId, replies),
  );
  patchQueriesData<TodoCommentReplyPages>(
    queryClient,
    { queryKey: TODO_COMMENT_QUERY_KEYS.threadReplies({ todoId, commentId: threadCommentId }) },
    (data) => appendRepliesToReplyPages(data, replies),
  );
}

/** 정렬을 바꾸기 전에 그 정렬의 묶음 목록을 받는다. 받은 첫 페이지가 있으면 다시 받지 않는다 */
export function fetchTodoCommentThreads<TData>(
  queryClient: QueryClient,
  options: TodoCommentThreadsQueryOptions<TData>,
) {
  return queryClient.infiniteQuery(options);
}

/** 펼치기 전에 답글을 받는다. 한 번 받은 답글은 다시 받지 않는다 */
export function ensureTodoCommentReplies<TData>(
  queryClient: QueryClient,
  options: TodoCommentRepliesQueryOptions<TData>,
) {
  return queryClient.infiniteQuery({ ...options, staleTime: 'static' });
}

/** 새 댓글의 자리(정렬·페이지)는 서버가 정하므로 묶음 목록만 다시 받는다 */
export function invalidateTodoCommentThreads(
  queryClient: QueryClient,
  { todoId }: TodoCommentCacheInput,
) {
  return queryClient.invalidateQueries(threadQueries(todoId));
}

export function invalidateTodoComments(
  queryClient: QueryClient,
  { todoId }: TodoCommentCacheInput,
) {
  return queryClient.invalidateQueries({ queryKey: TODO_COMMENT_QUERY_KEYS.todo({ todoId }) });
}

export function invalidateTodoCommentCount(
  queryClient: QueryClient,
  { todoId }: TodoCommentCacheInput,
) {
  return invalidateTodoSummaries(queryClient, { todoId });
}
