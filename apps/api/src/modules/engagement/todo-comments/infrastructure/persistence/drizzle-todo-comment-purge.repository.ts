import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, count, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";

import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { TodoCommentCount } from "#api/modules/planning/todos/planning-todos.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import {
  todoComment as todoCommentTable,
  todoCommentLike as todoCommentLikeTable,
} from "#api/platform/database/schema/engagement.schema";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type TodoCommentPurgePlan,
  TodoCommentPurgeRepositoryPort,
} from "../../application/ports/todo-comment-purge.repository.port.js";
import { TodoCommentId } from "../../domain/todo-comment-id.vo.js";
import { DELETED_COMMENT_AUTHOR } from "../../domain/todo-comments.constants.js";

@Injectable()
export class DrizzleTodoCommentPurgeRepository implements TodoCommentPurgeRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async planPurge(userId: UserId): Promise<TodoCommentPurgePlan> {
    // OR로 묶으면 두 인덱스를 못 쓰고 댓글 전체를 훑어, 쓴 글과 좋아요를 따로 찾아 합친다
    const authored = this.#db
      .select({ todoId: todoCommentTable.todoId })
      .from(todoCommentTable)
      .where(eq(todoCommentTable.authorId, userId.value));
    const liked = this.#db
      .select({ todoId: todoCommentTable.todoId })
      .from(todoCommentLikeTable)
      .innerJoin(todoCommentTable, eq(todoCommentTable.id, todoCommentLikeTable.commentId))
      .where(eq(todoCommentLikeTable.userId, userId.value));
    const affectedTodoRows = await union(authored, liked).orderBy(asc(todoCommentTable.todoId));
    const affectedTodoIds = affectedTodoRows.map((row) => row.todoId);
    if (affectedTodoIds.length === 0) {
      return { affectedTodoIds: [], commentIdsToLock: [] };
    }
    const commentRows = await this.#commentsOf(affectedTodoIds);
    return {
      affectedTodoIds: affectedTodoIds.map((todoId) => TodoId.reconstitute(todoId)),
      commentIdsToLock: commentRows.map((row) => TodoCommentId.reconstitute(row.id)),
    };
  }

  async purge(
    userId: UserId,
    plan: TodoCommentPurgePlan,
    now: Temporal.Instant,
  ): Promise<TodoCommentCount[]> {
    if (plan.affectedTodoIds.length === 0) {
      return [];
    }
    const todoIds = plan.affectedTodoIds.map((todoId) => todoId.value);
    await this.#commentsOf(todoIds).for("update");

    // 지울 사용자의 꺼진 좋아요도 FK를 잡고 있어 모두 지운다. 남은 좋아요 수는 아래에서 실제 행으로 다시 센다
    await this.#db
      .delete(todoCommentLikeTable)
      .where(eq(todoCommentLikeTable.userId, userId.value));
    const authored = this.#db
      .select({ id: todoCommentTable.id })
      .from(todoCommentTable)
      .where(eq(todoCommentTable.authorId, userId.value));
    await this.#db
      .update(todoCommentLikeTable)
      .set({ isActive: false, updatedAt: now })
      .where(
        and(
          eq(todoCommentLikeTable.isActive, true),
          inArray(todoCommentLikeTable.commentId, authored),
        ),
      );
    // 여러 작성자의 같은 요청 키가 시스템 작성자 아래서 충돌하지 않도록 행마다 새 UUID를 준다.
    await this.#db
      .update(todoCommentTable)
      .set({
        authorId: DELETED_COMMENT_AUTHOR.id,
        clientRequestId: sql`gen_random_uuid()`,
        requestFingerprint: null,
        content: null,
        likeCount: 0,
        deletedAt: sql`COALESCE(${todoCommentTable.deletedAt}, ${sql.param(now, todoCommentTable.deletedAt)})`,
        updatedAt: now,
      })
      .where(eq(todoCommentTable.authorId, userId.value));

    await this.#reconcileCounters(todoIds, now);
    return this.#countVisibleComments(todoIds);
  }

  async #reconcileCounters(todoIds: readonly number[], now: Temporal.Instant): Promise<void> {
    const database = this.#db;
    const affected = database.$with("affected_comments").as(
      database
        .select({
          id: todoCommentTable.id,
          parentId: todoCommentTable.parentId,
          deletedAt: todoCommentTable.deletedAt,
        })
        .from(todoCommentTable)
        .where(inArray(todoCommentTable.todoId, [...todoIds])),
    );
    // 두 관계를 먼저 합치면 좋아요와 답글의 곱만큼 행이 생겨 각각 집계한 뒤 결합한다.
    const activeLikes = database
      .select({ commentId: todoCommentLikeTable.commentId, total: count().as("active_like_count") })
      .from(todoCommentLikeTable)
      .innerJoin(affected, eq(affected.id, todoCommentLikeTable.commentId))
      .where(eq(todoCommentLikeTable.isActive, true))
      .groupBy(todoCommentLikeTable.commentId)
      .as("active_likes");
    const visibleReplies = database
      .select({ parentId: affected.parentId, total: count().as("visible_reply_count") })
      .from(affected)
      .where(and(isNotNull(affected.parentId), isNull(affected.deletedAt)))
      .groupBy(affected.parentId)
      .as("visible_replies");
    const likeCount = sql<number>`COALESCE(${activeLikes.total}, 0)::integer`;
    const replyCount = sql<number>`CASE WHEN ${affected.parentId} IS NULL
      THEN COALESCE(${visibleReplies.total}, 0)::integer ELSE ${todoCommentTable.replyCount} END`;
    await database
      .with(affected)
      .update(todoCommentTable)
      .set({ likeCount, replyCount, updatedAt: now })
      .from(affected)
      .leftJoin(activeLikes, eq(activeLikes.commentId, affected.id))
      .leftJoin(visibleReplies, eq(visibleReplies.parentId, affected.id))
      .where(
        and(
          eq(todoCommentTable.id, affected.id),
          or(
            ne(todoCommentTable.likeCount, likeCount),
            ne(todoCommentTable.replyCount, replyCount),
          ),
        ),
      );
  }

  async #countVisibleComments(todoIds: readonly number[]): Promise<TodoCommentCount[]> {
    const rows = await this.#db
      .select({ todoId: todoCommentTable.todoId, commentCount: count() })
      .from(todoCommentTable)
      .where(
        and(inArray(todoCommentTable.todoId, [...todoIds]), isNull(todoCommentTable.deletedAt)),
      )
      .groupBy(todoCommentTable.todoId);
    const counts = new Map(rows.map((row) => [row.todoId, row.commentCount]));
    return todoIds.map((todoId) => ({
      todoId: TodoId.reconstitute(todoId),
      commentCount: counts.get(todoId) ?? 0,
    }));
  }

  /** 잠금 순서를 계획과 정리에서 같게 두려고 글 id 오름차순으로 고정한다 */
  #commentsOf(todoIds: readonly number[]) {
    return this.#db
      .select({ id: todoCommentTable.id })
      .from(todoCommentTable)
      .where(inArray(todoCommentTable.todoId, [...todoIds]))
      .orderBy(asc(todoCommentTable.id));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
