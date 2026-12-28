import {
  TodoCommentLike,
  type TodoCommentLikeRepositoryPort,
} from "#api/modules/engagement/todo-comment-likes/engagement-todo-comment-likes.public";
import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { UserBlockReaderPort } from "#api/modules/social/user-blocks/social-user-blocks.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoCommentId } from "../../domain/todo-comment-id.vo.js";
import type { TodoCommentAccessReaderPort } from "../ports/todo-comment-access.reader.port.js";
import type { TodoCommentNotificationPort } from "../ports/todo-comment-notification.port.js";
import type { TodoCommentReaderPort } from "../ports/todo-comment.reader.port.js";
import type { TodoCommentRepositoryPort } from "../ports/todo-comment.repository.port.js";
import type { TodoCommentLikeStateReadModel } from "../read-models/todo-comment.read-model.js";
import {
  blockedCounterpart,
  commentNotFound,
  commentStateConflict,
  todoNotFound,
} from "../todo-comments.errors.js";
import { TodoCommentLockKeys } from "../todo-comments.lock-keys.js";
import { TodoCommentLogEvent } from "../todo-comments.log-events.js";
import type { SettleAfterCommitUseCase } from "./settle-after-commit.use-case.js";

export interface LikeTodoCommentCommand {
  readonly todoId: number;
  readonly commentId: string;
  readonly userId: string;
}

interface LikeTodoCommentDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly accessReader: Pick<
    TodoCommentAccessReaderPort,
    "findAccessibleTodoOwnerId" | "findAccessibleTodoTitle"
  >;
  readonly reader: Pick<TodoCommentReaderPort, "findUserDisplayName">;
  readonly repository: Pick<TodoCommentRepositoryPort, "findByIdAndTodoId" | "save">;
  readonly likeRepository: Pick<TodoCommentLikeRepositoryPort, "findByCommentIdAndUserId" | "save">;
  readonly notification: Pick<TodoCommentNotificationPort, "notifyCommentLiked">;
  readonly blockReader: Pick<UserBlockReaderPort, "listBlockedCounterpartIds">;
  readonly settleAfterCommit: Pick<SettleAfterCommitUseCase, "execute">;
}

interface LikeOutcome {
  readonly likeCount: number;
  readonly isNotificationPending: boolean;
}

/** 이미 누른 좋아요도 성공한다. 알림은 한 번만 보내고, 껐다 켜도 다시 알리지 않는다 */
export class LikeTodoCommentUseCase {
  readonly #dependencies: LikeTodoCommentDependencies;

  constructor(dependencies: LikeTodoCommentDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: LikeTodoCommentCommand): Promise<TodoCommentLikeStateReadModel> {
    const { unitOfWork, settleAfterCommit } = this.#dependencies;
    const outcome = await unitOfWork.run(() => this.#like(command));
    if (outcome.isNotificationPending) {
      await settleAfterCommit.execute([
        {
          failureEvent: TodoCommentLogEvent.LIKE_NOTIFICATION_FAILED,
          context: {
            todoId: command.todoId,
            commentId: command.commentId,
            userId: command.userId,
          },
          run: () => this.#notifyLiked(command),
        },
      ]);
    }
    return { commentId: command.commentId, isLiked: true, likeCount: outcome.likeCount };
  }

  async #like(command: LikeTodoCommentCommand): Promise<LikeOutcome> {
    const { mutationLock, clock, accessReader, repository, likeRepository, blockReader } =
      this.#dependencies;
    const todoId = TodoId.reconstitute(command.todoId);
    const commentId = TodoCommentId.reconstitute(command.commentId);
    const userId = UserId.reconstitute(command.userId);
    await mutationLock.acquire([TodoCommentLockKeys.comment(commentId)]);
    if ((await accessReader.findAccessibleTodoOwnerId(todoId, userId)) == null) {
      throw todoNotFound(todoId);
    }
    const comment = await repository.findByIdAndTodoId(commentId, todoId);
    if (comment == null) {
      throw commentNotFound(commentId);
    }
    comment.assertActive();
    const blockedIds = await blockReader.listBlockedCounterpartIds(userId, [comment.authorId]);
    if (blockedIds.has(comment.authorId.value)) {
      throw blockedCounterpart();
    }
    const existing = await likeRepository.findByCommentIdAndUserId(commentId, userId);
    const now = clock.now();
    const commentLike = existing ?? TodoCommentLike.create({ commentId, userId, now });
    if (existing == null || existing.like(now)) {
      await likeRepository.save(commentLike);
      comment.addLike(now);
      await repository.save(comment);
    }
    return {
      likeCount: comment.likeCount,
      isNotificationPending: !comment.isAuthoredBy(userId) && commentLike.isNotificationPending(),
    };
  }

  /** 알림과 발송 outbox를 저장하는 동안 취소·재설정이 끼어들지 않도록 같은 댓글 잠금 안에서 다시 확인한다 */
  async #notifyLiked(command: LikeTodoCommentCommand): Promise<void> {
    const {
      unitOfWork,
      mutationLock,
      clock,
      accessReader,
      blockReader,
      reader,
      repository,
      likeRepository,
      notification,
    } = this.#dependencies;
    const todoId = TodoId.reconstitute(command.todoId);
    const commentId = TodoCommentId.reconstitute(command.commentId);
    const userId = UserId.reconstitute(command.userId);
    await unitOfWork.run(async () => {
      await mutationLock.acquire([TodoCommentLockKeys.comment(commentId)]);
      const comment = await repository.findByIdAndTodoId(commentId, todoId);
      if (comment == null || comment.isDeleted()) {
        return;
      }
      const like = await likeRepository.findByCommentIdAndUserId(commentId, userId);
      if (like?.isNotificationPending() !== true) {
        return;
      }
      const todoTitle = await accessReader.findAccessibleTodoTitle(todoId, comment.authorId);
      // 받는 사람이 할 일을 볼 수 없게 됐으면 눌러도 열 수 없어 알리지 않는다
      if (todoTitle == null) {
        return;
      }
      const blocked = await blockReader.listBlockedCounterpartIds(userId, [comment.authorId]);
      if (blocked.has(comment.authorId.value)) {
        return;
      }
      await notification.notifyCommentLiked({
        recipientId: comment.authorId,
        senderId: userId,
        senderName: await reader.findUserDisplayName(userId),
        todoId,
        todoTitle,
        commentId,
        threadRootId: comment.threadCommentId,
      });
      if (!like.markNotified(clock.now())) {
        throw commentStateConflict(commentId);
      }
      await likeRepository.save(like);
    });
  }
}
