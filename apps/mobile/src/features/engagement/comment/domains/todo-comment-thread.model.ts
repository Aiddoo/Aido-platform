import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { z } from 'zod';

import { type TodoComment, TodoCommentPolicy, todoCommentSchema } from './todo-comment.model';

/** 한 묶음: 댓글 하나와 그 답글. 답글의 답글도 같은 묶음에 붙어 깊이는 두 단이다 */
export const todoCommentThreadSchema = z.object({
  comment: todoCommentSchema,
  previewReply: todoCommentSchema.nullable(),
  replySummary: z.object({ totalCount: z.int().nonnegative() }),
});
export type TodoCommentThread = z.infer<typeof todoCommentThreadSchema>;

const todoCommentThreadAnchorSchema = z.object({
  threadCommentId: z.string(),
  replyId: z.string().nullable(),
});
export type TodoCommentThreadAnchor = z.infer<typeof todoCommentThreadAnchorSchema>;

/** 알림이 가리킨 자리에서 열 수 있어 앞쪽으로도 이어 받는다. 첫 쪽이면 `previousCursor`가 null이다 */
export const todoCommentThreadPageSchema = cursorPageSchema(
  todoCommentThreadSchema,
  z.string(),
).extend({
  previousCursor: z.string().nullable(),
  anchor: todoCommentThreadAnchorSchema.nullable(),
});
export type TodoCommentThreadPage = z.infer<typeof todoCommentThreadPageSchema>;

const todoCommentReplyPageSchema = cursorPageSchema(todoCommentSchema, z.string()).extend({
  previousCursor: z.string().nullable(),
});
export type TodoCommentReplyPage = z.infer<typeof todoCommentReplyPageSchema>;

function withReplyCount(thread: TodoCommentThread, replyCount: number): TodoCommentThread {
  const totalCount = Math.max(0, replyCount);

  return {
    ...thread,
    comment: { ...thread.comment, replyCount: totalCount },
    replySummary: { totalCount },
  };
}

export const TodoCommentThreadPolicy = {
  /** 아직 불러오지 않은 답글 수 */
  getRemainingReplyCount(thread: TodoCommentThread, loadedCount: number) {
    return Math.max(0, thread.replySummary.totalCount - loadedCount);
  },

  hasReplies(thread: TodoCommentThread) {
    return thread.replySummary.totalCount > 0;
  },

  /** 알림·링크로 연 위치가 이 묶음의 답글이면 그 답글. 댓글 자신이거나 다른 묶음이면 null */
  findAnchoredReplyId(thread: TodoCommentThread, anchor: TodoCommentThreadAnchor | null) {
    return anchor?.threadCommentId === thread.comment.id ? anchor.replyId : null;
  },

  findCommentInThread(thread: TodoCommentThread, commentId: string): TodoComment | null {
    return (
      [thread.comment, thread.previewReply].find((comment) => comment?.id === commentId) ?? null
    );
  },

  // 새 답글은 묶음 수만 늘리고, 대표 답글이 없던 묶음은 그 답글을 대표로 보인다
  withReplyAdded(thread: TodoCommentThread, replies: readonly TodoComment[]): TodoCommentThread {
    const [firstReply] = replies;
    const withPreview =
      thread.previewReply == null && firstReply != null
        ? { ...thread, previewReply: firstReply }
        : thread;

    return withReplyCount(withPreview, thread.replySummary.totalCount + replies.length);
  },

  // 답글이 남은 댓글은 tombstone이 되고, 답글 없는 tombstone 댓글은 묶음째 사라져 null이다
  withCommentRemoved(thread: TodoCommentThread, removed: TodoComment): TodoCommentThread | null {
    if (thread.comment.id === removed.id) {
      return this.hasReplies(thread)
        ? { ...thread, comment: TodoCommentPolicy.withTombstoned(thread.comment) }
        : null;
    }

    if (removed.threadCommentId !== thread.comment.id) {
      return thread;
    }

    const withoutPreview =
      thread.previewReply?.id === removed.id ? { ...thread, previewReply: null } : thread;
    const next = withReplyCount(withoutPreview, thread.replySummary.totalCount - 1);

    return next.comment.isDeleted && next.replySummary.totalCount === 0 ? null : next;
  },
};
