import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import {
  databaseConstraint,
  isUniqueConstraintViolation,
} from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todoComment as todoCommentTable } from "#api/platform/database/schema/engagement.schema";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoCommentRepositoryPort } from "../../application/ports/todo-comment.repository.port.js";
import { todoCommentIdempotencyRace } from "../../application/todo-comments.errors.js";
import type { TodoCommentId } from "../../domain/todo-comment-id.vo.js";
import type { TodoCommentRequestId } from "../../domain/todo-comment-request-id.vo.js";
import type { TodoComment } from "../../domain/todo-comment.aggregate.js";
import { toTodoComment, toTodoCommentRow } from "./todo-comment-row.mapper.js";

const CLIENT_REQUEST_UNIQUE_CONSTRAINT = "TodoComment_authorId_clientRequestId_key";

const excluded = alias(todoCommentTable, "excluded");

@Injectable()
export class DrizzleTodoCommentRepository implements TodoCommentRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findByIdAndTodoId(commentId: TodoCommentId, todoId: TodoId): Promise<TodoComment | null> {
    const row = await this.#db.query.todoComment.findFirst({
      where: { id: commentId.value, todoId: todoId.value },
    });
    return row == null ? null : toTodoComment(row);
  }

  async listByAuthorIdAndClientRequestIds(
    authorId: UserId,
    clientRequestIds: readonly TodoCommentRequestId[],
  ): Promise<TodoComment[]> {
    if (clientRequestIds.length === 0) {
      return [];
    }
    const rows = await this.#db
      .select()
      .from(todoCommentTable)
      .where(
        and(
          eq(todoCommentTable.authorId, authorId.value),
          inArray(
            todoCommentTable.clientRequestId,
            clientRequestIds.map((requestId) => requestId.value),
          ),
        ),
      );
    return rows.map(toTodoComment);
  }

  save(comment: TodoComment): Promise<void> {
    return this.saveAll([comment]);
  }

  async saveAll(comments: readonly TodoComment[]): Promise<void> {
    if (comments.length === 0) {
      return;
    }
    // 부모를 가리키는 FK는 문장 끝에 확인하므로 앞 글에 답하는 글을 한 INSERT에 같이 넣을 수 있다
    try {
      await this.#db
        .insert(todoCommentTable)
        .values(comments.map(toTodoCommentRow))
        .onConflictDoUpdate({
          target: todoCommentTable.id,
          set: {
            content: excluded.content,
            likeCount: excluded.likeCount,
            replyCount: excluded.replyCount,
            deletedAt: excluded.deletedAt,
            editedAt: excluded.editedAt,
            updatedAt: excluded.updatedAt,
          },
        });
    } catch (error) {
      // 같은 작성자의 멱등 키 유니크 위반은 동시에 같은 요청을 쓴 경합이다. 호출자가 먼저 쓴 글을 다시 읽는다
      if (
        isUniqueConstraintViolation(error) &&
        databaseConstraint(error) === CLIENT_REQUEST_UNIQUE_CONSTRAINT
      ) {
        throw todoCommentIdempotencyRace();
      }
      throw error;
    }
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
