import { TODO_COMMENT_SORT, type TodoCommentSort } from '@aido/api/vocabulary';
import { useTodoCommentApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { MINUTE_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { getNextCursor } from '@src/shared/query/cursor-page';
import { infiniteQueryOptions } from '@tanstack/react-query';

import type { TodoCommentApi } from '../apis/todo-comment.api';
import { toRepliesQuery, toThreadsQuery } from '../apis/todo-comment.mapper';
import {
  flattenReplyPages,
  flattenThreadPages,
  INITIAL_TODO_COMMENT_PAGE_PARAM,
  type TodoCommentReplyPages,
  type TodoCommentThreadPages,
} from './todo-comment-pages-cache';
import { TODO_COMMENT_QUERY_KEYS } from './todo-comment-query-keys';

const TODO_COMMENT_QUERY_TIMING = {
  latestStaleTimeMs: 30 * SECOND_MS,
  popularStaleTimeMs: 10 * SECOND_MS,
  gcTimeMs: 30 * MINUTE_MS,
} as const;

interface TodoCommentThreadsQueryInput {
  todoId: number;
  sort: TodoCommentSort;
  anchorCommentId: string | null;
}

interface TodoCommentRepliesQueryInput {
  todoId: number;
  commentId: string;
  aroundReplyId: string | null;
}

function selectTodoCommentThreads(data: TodoCommentThreadPages) {
  return {
    threads: flattenThreadPages(data),
    anchor: data.pages[0]?.anchor ?? null,
  };
}

function selectTodoCommentReplies(data: TodoCommentReplyPages) {
  return flattenReplyPages(data);
}

export function useGetTodoCommentThreadsInfiniteQueryOptions({
  todoId,
  sort,
  anchorCommentId,
}: TodoCommentThreadsQueryInput) {
  const todoCommentApi = useTodoCommentApi();

  return infiniteQueryOptions({
    queryKey: TODO_COMMENT_QUERY_KEYS.threads({ todoId, sort, anchorCommentId }),
    initialPageParam: INITIAL_TODO_COMMENT_PAGE_PARAM,
    queryFn: async ({ pageParam, signal }) =>
      unwrap(
        await todoCommentApi.getThreads(
          todoId,
          toThreadsQuery(pageParam, { sort, anchorCommentId }),
          signal,
        ),
      ),
    getNextPageParam: getNextCursor,
    getPreviousPageParam: (firstPage) => firstPage.previousCursor ?? undefined,
    staleTime:
      sort === TODO_COMMENT_SORT.POPULAR
        ? TODO_COMMENT_QUERY_TIMING.popularStaleTimeMs
        : TODO_COMMENT_QUERY_TIMING.latestStaleTimeMs,
    gcTime: TODO_COMMENT_QUERY_TIMING.gcTimeMs,
    select: selectTodoCommentThreads,
    meta: { refreshOnBlockChange: true },
  });
}

export function useGetTodoCommentRepliesInfiniteQueryOptions(input: TodoCommentRepliesQueryInput) {
  return createRepliesOptions(useTodoCommentApi(), input);
}

export type TodoCommentRepliesOptions = ReturnType<typeof createRepliesOptions>;

function createRepliesOptions(
  todoCommentApi: TodoCommentApi,
  { todoId, commentId, aroundReplyId }: TodoCommentRepliesQueryInput,
) {
  return infiniteQueryOptions({
    queryKey: TODO_COMMENT_QUERY_KEYS.replies({ todoId, commentId, aroundReplyId }),
    initialPageParam: INITIAL_TODO_COMMENT_PAGE_PARAM,
    queryFn: async ({ pageParam, signal }) =>
      unwrap(
        await todoCommentApi.getReplies(
          todoId,
          commentId,
          toRepliesQuery(pageParam, { aroundReplyId }),
          signal,
        ),
      ),
    getNextPageParam: getNextCursor,
    getPreviousPageParam: (firstPage) => firstPage.previousCursor ?? undefined,
    staleTime: TODO_COMMENT_QUERY_TIMING.latestStaleTimeMs,
    gcTime: TODO_COMMENT_QUERY_TIMING.gcTimeMs,
    select: selectTodoCommentReplies,
    meta: { refreshOnBlockChange: true },
  });
}
