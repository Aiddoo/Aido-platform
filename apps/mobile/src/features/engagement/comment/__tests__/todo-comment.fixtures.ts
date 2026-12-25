import { todoCommentSchema as todoCommentDtoSchema } from '@aido/api/contracts/todo-comment/v2';
import { defineFixture } from '@src/testing/fixture';

import {
  type TodoCommentThread,
  todoCommentThreadSchema,
} from '../domains/todo-comment-thread.model';
import { type TodoComment, todoCommentSchema } from '../domains/todo-comment.model';

export const TODO_ID = 42;

export const createTodoComment = defineFixture(todoCommentSchema, {
  id: 'comment-1',
  todoId: TODO_ID,
  threadCommentId: null,
  replyTo: null,
  author: {
    id: 'user-1',
    name: '김철수',
    userTag: 'WNTQJEEE',
    profileImage: null,
    isTodoOwner: true,
  },
  content: '오늘 운동 완료!',
  likeCount: 0,
  replyCount: 0,
  isDeleted: false,
  isAuthorBlocked: false,
  isEdited: false,
  viewer: {
    isLiked: false,
    canEdit: true,
    canDelete: true,
    canReply: true,
    canReport: false,
    canBlock: false,
  },
  createdAt: '2026-08-15T09:00:00.000Z',
  editedAt: null,
});

/** 묶음 조회(v2) 댓글 응답. 기본은 내 할 일에 친구가 쓴 댓글이다 */
export const createTodoCommentDto = defineFixture(todoCommentDtoSchema, {
  id: 'ckcomment0001',
  todoId: TODO_ID,
  threadCommentId: null,
  replyTo: null,
  author: {
    id: 'clz7x5p8k0002qz0z8z8z8z8z',
    name: '안드친구',
    userTag: 'FRIEND01',
    profileImage: null,
    isTodoOwner: false,
  },
  content: '오늘도 화이팅!',
  likeCount: 0,
  replyCount: 0,
  isDeleted: false,
  isAuthorBlocked: false,
  isEdited: false,
  viewer: {
    isLiked: false,
    canEdit: false,
    canDelete: true,
    canReply: true,
    canReport: true,
    canBlock: true,
  },
  createdAt: '2026-08-15T09:00:00.000Z',
  editedAt: null,
});

export function createTodoCommentReply(
  head: TodoComment,
  overrides?: Partial<TodoComment>,
): TodoComment {
  return createTodoComment({
    id: `${head.id}-reply`,
    threadCommentId: head.id,
    author: {
      id: 'user-2',
      name: '이영희',
      userTag: '2DX97AMT',
      profileImage: null,
      isTodoOwner: false,
    },
    content: '저도 같이 해요',
    replyTo: { commentId: head.id, authorName: head.author?.name ?? null },
    viewer: {
      isLiked: false,
      canEdit: false,
      canDelete: false,
      canReply: true,
      canReport: true,
      canBlock: true,
    },
    ...overrides,
  });
}

export function createTodoCommentThread(overrides?: Partial<TodoCommentThread>): TodoCommentThread {
  const comment = overrides?.comment ?? createTodoComment({ replyCount: 1 });
  const previewReply =
    // oxlint-disable-next-line aido/no-strict-nullish -- null은 대표 답글이 없는 묶음, undefined는 기본 대표 답글이다
    overrides?.previewReply === undefined
      ? createTodoCommentReply(comment)
      : overrides.previewReply;

  return todoCommentThreadSchema.parse({
    comment,
    previewReply,
    replySummary: { totalCount: comment.replyCount },
    ...overrides,
  });
}
