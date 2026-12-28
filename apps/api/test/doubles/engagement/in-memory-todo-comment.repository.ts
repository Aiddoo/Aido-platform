import { pick } from "es-toolkit";

import { TodoCommentRepositoryPort } from "#api/modules/engagement/todo-comments/application/ports/todo-comment.repository.port";
import { todoCommentIdempotencyRace } from "#api/modules/engagement/todo-comments/application/todo-comments.errors";
import type { TodoCommentId } from "#api/modules/engagement/todo-comments/domain/todo-comment-id.vo";
import type { TodoCommentRequestId } from "#api/modules/engagement/todo-comments/domain/todo-comment-request-id.vo";
import { TodoComment } from "#api/modules/engagement/todo-comments/domain/todo-comment.aggregate";
import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

// 저장 사본을 두어 save 없이 바꾼 Aggregate가 저장소 상태로 새지 않게 한다
function copyOf(comment: TodoComment): TodoComment {
  return TodoComment.reconstitute(comment.toPrimitives());
}

export class InMemoryTodoCommentRepository extends TodoCommentRepositoryPort {
  #comments = new Map<string, TodoComment>();

  constructor(comments: readonly TodoComment[] = []) {
    super();
    for (const comment of comments) {
      this.#comments.set(comment.id.value, copyOf(comment));
    }
  }

  /** 저장된 모든 글의 사본. 테스트 확인과 다른 대역이 읽는 데 쓴다 */
  list(): TodoComment[] {
    return [...this.#comments.values()].map(copyOf);
  }

  async findByIdAndTodoId(commentId: TodoCommentId, todoId: TodoId): Promise<TodoComment | null> {
    const comment = this.#comments.get(commentId.value);
    return comment != null && comment.todoId.equals(todoId) ? copyOf(comment) : null;
  }

  async listByAuthorIdAndClientRequestIds(
    authorId: UserId,
    clientRequestIds: readonly TodoCommentRequestId[],
  ): Promise<TodoComment[]> {
    const requested = new Set(clientRequestIds.map((requestId) => requestId.canonicalValue));
    return this.list().filter(
      (comment) =>
        comment.authorId.equals(authorId) && requested.has(comment.clientRequestId.canonicalValue),
    );
  }

  save(comment: TodoComment): Promise<void> {
    return this.saveAll([comment]);
  }

  async saveAll(comments: readonly TodoComment[]): Promise<void> {
    // 한 문장처럼 하나라도 겹치면 아무것도 넣지 않는다
    const staged = new Map(this.#comments);
    for (const comment of comments) {
      const stored = staged.get(comment.id.value);
      if (stored == null) {
        const isDuplicateRequest = staged
          .values()
          .some(
            (other) =>
              other.authorId.equals(comment.authorId) &&
              other.clientRequestId.canonicalValue === comment.clientRequestId.canonicalValue,
          );
        if (isDuplicateRequest) {
          throw todoCommentIdempotencyRace();
        }
        staged.set(comment.id.value, copyOf(comment));
        continue;
      }
      const changes = pick(comment.toPrimitives(), [
        "content",
        "likeCount",
        "replyCount",
        "deletedAt",
        "editedAt",
        "updatedAt",
      ]);
      staged.set(
        comment.id.value,
        TodoComment.reconstitute({ ...stored.toPrimitives(), ...changes }),
      );
    }
    this.#comments = staged;
  }

  /** 계정 정리 대역이 저장소를 거치지 않고 바꾸는 칸(작성자·멱등 키) */
  replace(comment: TodoComment): void {
    this.#comments.set(comment.id.value, copyOf(comment));
  }
}
