import { uniq } from "es-toolkit";

import type { TodoCommentLikeReaderPort } from "#api/modules/engagement/todo-comment-likes/engagement-todo-comment-likes.public";
import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type {
  TodoEngagementCounterPort,
  TodoViewCacheInvalidatorPort,
} from "#api/modules/planning/todos/planning-todos.public";
import type { UserBlockReaderPort } from "#api/modules/social/user-blocks/social-user-blocks.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { CommentPlacement } from "../../domain/comment-placement.vo.js";
import {
  fingerprintTodoCommentChain,
  matchTodoCommentChainReplay,
  type TodoCommentChainRequest,
} from "../../domain/todo-comment-chain.domain-service.js";
import { TodoCommentContent } from "../../domain/todo-comment-content.vo.js";
import { TodoCommentId } from "../../domain/todo-comment-id.vo.js";
import { TodoCommentRequestId } from "../../domain/todo-comment-request-id.vo.js";
import { TodoComment } from "../../domain/todo-comment.aggregate.js";
import type { TodoCommentAccessReaderPort } from "../ports/todo-comment-access.reader.port.js";
import type {
  TodoCommentNotificationPort,
  TodoCommentWrittenInput,
} from "../ports/todo-comment-notification.port.js";
import type { TodoCommentReaderPort } from "../ports/todo-comment.reader.port.js";
import type { TodoCommentRepositoryPort } from "../ports/todo-comment.repository.port.js";
import {
  listCommentAuthorIds,
  type TodoCommentsWithViewerReadModel,
} from "../read-models/todo-comment.read-model.js";
import {
  blockedCounterpart,
  commentNotFound,
  commentStateConflict,
  invalidCommentRequest,
  TodoCommentIdempotencyRaceError,
  todoNotFound,
} from "../todo-comments.errors.js";
import { TodoCommentLockKeys } from "../todo-comments.lock-keys.js";
import { TodoCommentLogEvent } from "../todo-comments.log-events.js";
import type { SettleAfterCommitUseCase } from "./settle-after-commit.use-case.js";

export interface WriteTodoCommentChainCommand {
  readonly todoId: number;
  readonly authorId: string;
  readonly parentId: string | null;
  readonly items: readonly { readonly clientRequestId: string; readonly content: string }[];
}

interface WriteOutcome {
  readonly result: TodoCommentsWithViewerReadModel;
  readonly activity: Omit<TodoCommentWrittenInput, "todoTitle"> | null;
}

interface WriteTodoCommentChainDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly accessReader: Pick<
    TodoCommentAccessReaderPort,
    "findAccessibleTodoOwnerId" | "findAccessibleTodoTitle"
  >;
  readonly reader: Pick<TodoCommentReaderPort, "listComments">;
  readonly likeReader: Pick<TodoCommentLikeReaderPort, "listLikedCommentIds">;
  readonly repository: Pick<
    TodoCommentRepositoryPort,
    "findByIdAndTodoId" | "listByAuthorIdAndClientRequestIds" | "save" | "saveAll"
  >;
  readonly engagementCounter: Pick<TodoEngagementCounterPort, "increaseCommentCount">;
  readonly notification: Pick<TodoCommentNotificationPort, "notifyCommentsWritten">;
  readonly blockReader: Pick<UserBlockReaderPort, "listBlockedCounterpartIds">;
  readonly todoViewCache: Pick<TodoViewCacheInvalidatorPort, "invalidateForTodo">;
  readonly settleAfterCommit: Pick<SettleAfterCommitUseCase, "execute">;
}

function toRequest(command: WriteTodoCommentChainCommand): TodoCommentChainRequest {
  if (command.items.length === 0) {
    throw invalidCommentRequest();
  }
  return {
    todoId: TodoId.reconstitute(command.todoId),
    authorId: UserId.reconstitute(command.authorId),
    parentId: command.parentId == null ? null : TodoCommentId.reconstitute(command.parentId),
    items: command.items.map((item) => ({
      clientRequestId: TodoCommentRequestId.reconstitute(item.clientRequestId),
      content: TodoCommentContent.create(item.content),
    })),
  };
}

/** 이어 쓴 글은 모두 같은 묶음에 붙고 각자 바로 앞 글에 답한다. 같은 멱등 키로 다시 보내면 원래 글을 돌려준다 */
export class WriteTodoCommentChainUseCase {
  readonly #dependencies: WriteTodoCommentChainDependencies;

  constructor(dependencies: WriteTodoCommentChainDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: WriteTodoCommentChainCommand): Promise<TodoCommentsWithViewerReadModel> {
    const { accessReader, notification, blockReader, todoViewCache, settleAfterCommit } =
      this.#dependencies;
    const request = toRequest(command);
    const { result, activity } = await this.#resolveWrite(request);

    if (activity != null) {
      const context = { todoId: command.todoId, userId: command.authorId };
      await settleAfterCommit.execute([
        {
          failureEvent: TodoCommentLogEvent.VIEW_CACHE_INVALIDATION_FAILED,
          context,
          run: () => todoViewCache.invalidateForTodo(request.todoId),
        },
        {
          failureEvent: TodoCommentLogEvent.WRITE_NOTIFICATION_FAILED,
          context,
          run: async () => {
            const { todoId, senderId, recipientId } = activity;
            if (senderId.equals(recipientId)) {
              return;
            }
            const todoTitle = await accessReader.findAccessibleTodoTitle(todoId, recipientId);
            if (todoTitle == null) {
              return;
            }
            const blocked = await blockReader.listBlockedCounterpartIds(senderId, [recipientId]);
            if (!blocked.has(recipientId.value)) {
              await notification.notifyCommentsWritten({ ...activity, todoTitle });
            }
          },
        },
      ]);
    }

    return result;
  }

  async #resolveWrite(request: TodoCommentChainRequest): Promise<WriteOutcome> {
    try {
      return await this.#write(request);
    } catch (error) {
      if (!(error instanceof TodoCommentIdempotencyRaceError)) {
        throw error;
      }
      return this.#replayAfterRace(request);
    }
  }

  #write(request: TodoCommentChainRequest): Promise<WriteOutcome> {
    const { unitOfWork, mutationLock, repository, blockReader } = this.#dependencies;
    const { todoId, authorId, parentId } = request;
    return unitOfWork.run(async () => {
      const lockKeys = request.items.map((item) =>
        TodoCommentLockKeys.request(authorId, item.clientRequestId),
      );
      // 답글 수를 바꾸는 묶음 머리까지 삭제와 같은 순서로 한 번에 잠근다. 묶음 머리는 바뀌지 않는다
      const target = parentId == null ? null : await repository.findByIdAndTodoId(parentId, todoId);
      if (target != null) {
        lockKeys.push(
          ...uniq([target.id, target.threadCommentId].map(TodoCommentLockKeys.comment)),
        );
      }
      await mutationLock.acquire(lockKeys);
      const todoOwnerId = await this.#requireAccessibleOwnerId(request);
      if (parentId != null && target == null) {
        throw commentNotFound(parentId);
      }
      const replayIds = await this.#findReplay(request);
      if (replayIds != null) {
        return this.#loadReplay(request, replayIds);
      }

      const replyTarget =
        parentId == null ? null : await repository.findByIdAndTodoId(parentId, todoId);
      if (parentId != null && replyTarget == null) {
        throw commentNotFound(parentId);
      }
      const blockedAuthorIds =
        replyTarget == null
          ? new Set<string>()
          : await blockReader.listBlockedCounterpartIds(authorId, [replyTarget.authorId]);
      if (replyTarget != null && blockedAuthorIds.has(replyTarget.authorId.value)) {
        throw blockedCounterpart();
      }
      const thread = replyTarget == null ? null : await this.#findThread(replyTarget);
      const created = await this.#createChain(request, replyTarget);
      await this.#dependencies.engagementCounter.increaseCommentCount(todoId, created.length);
      if (thread != null) {
        thread.addReplies(created.length, this.#dependencies.clock.now());
        await repository.save(thread);
      }

      const commentIds = created.map((comment) => comment.id);
      const written = await this.#dependencies.reader.listComments(todoId, commentIds);
      const first = written[0];
      const firstId = commentIds[0];
      if (first == null || firstId == null || written.length !== commentIds.length) {
        throw commentStateConflict();
      }
      return {
        result: {
          comments: written,
          viewer: { viewerId: authorId.value, likedCommentIds: new Set(), blockedAuthorIds },
        },
        activity: {
          recipientId: replyTarget?.authorId ?? todoOwnerId,
          senderId: authorId,
          senderName: first.authorName,
          todoId,
          commentId: firstId,
          threadRootId: replyTarget?.threadCommentId ?? firstId,
          replyTarget: replyTarget?.placement.kind ?? null,
          commentCount: created.length,
        },
      };
    });
  }

  // 묶음 안 답글은 작성 시각 순서라 같은 시각에 1ms씩 더해 쓴 순서를 남긴다
  async #createChain(
    request: TodoCommentChainRequest,
    replyTarget: TodoComment | null,
  ): Promise<TodoComment[]> {
    const { repository, clock } = this.#dependencies;
    const now = clock.now().round({ smallestUnit: "millisecond", roundingMode: "floor" });
    const requestFingerprint = fingerprintTodoCommentChain(request);
    const created: TodoComment[] = [];
    let target = replyTarget;
    for (const [index, item] of request.items.entries()) {
      const comment = TodoComment.create({
        id: TodoCommentId.generate(),
        todoId: request.todoId,
        authorId: request.authorId,
        placement: target == null ? CommentPlacement.create(null) : target.placeReply(),
        content: item.content,
        clientRequestId: item.clientRequestId,
        requestFingerprint,
        createdAt: now.add({ milliseconds: index }),
      });
      if (target == null && request.items.length > 1) {
        comment.addReplies(request.items.length - 1, now);
      }
      created.push(comment);
      target = comment;
    }
    await repository.saveAll(created);
    return created;
  }

  async #requireAccessibleOwnerId(request: TodoCommentChainRequest): Promise<UserId> {
    const todoOwnerId = await this.#dependencies.accessReader.findAccessibleTodoOwnerId(
      request.todoId,
      request.authorId,
    );
    if (todoOwnerId == null) {
      throw todoNotFound(request.todoId);
    }
    return todoOwnerId;
  }

  async #findReplay(request: TodoCommentChainRequest): Promise<readonly TodoCommentId[] | null> {
    const stored = await this.#dependencies.repository.listByAuthorIdAndClientRequestIds(
      request.authorId,
      request.items.map((item) => item.clientRequestId),
    );
    const replay = matchTodoCommentChainReplay({ request, stored });
    if (!replay.ok) {
      throw invalidCommentRequest();
    }
    return replay.commentIds;
  }

  async #findThread(replyTarget: TodoComment): Promise<TodoComment> {
    if (!replyTarget.isReply()) {
      return replyTarget;
    }
    const thread = await this.#dependencies.repository.findByIdAndTodoId(
      replyTarget.threadCommentId,
      replyTarget.todoId,
    );
    if (thread == null) {
      throw commentStateConflict(replyTarget.threadCommentId);
    }
    return thread;
  }

  /** 유니크 제약 위반으로 실패한 트랜잭션은 버리고 새 UoW에서 먼저 저장한 요청의 글을 읽는다 */
  #replayAfterRace(request: TodoCommentChainRequest): Promise<WriteOutcome> {
    return this.#dependencies.unitOfWork.run(async () => {
      await this.#requireAccessibleOwnerId(request);
      const replayIds = await this.#findReplay(request);
      if (replayIds == null) {
        throw commentStateConflict();
      }
      return this.#loadReplay(request, replayIds);
    });
  }

  async #loadReplay(
    request: TodoCommentChainRequest,
    commentIds: readonly TodoCommentId[],
  ): Promise<WriteOutcome> {
    const { reader, likeReader, blockReader } = this.#dependencies;
    const written = await reader.listComments(request.todoId, commentIds);
    if (written.length === 0) {
      throw commentStateConflict();
    }
    if (written.length !== commentIds.length) {
      throw invalidCommentRequest();
    }
    const likedCommentIds = await likeReader.listLikedCommentIds(commentIds, request.authorId);
    const blockedAuthorIds = await blockReader.listBlockedCounterpartIds(
      request.authorId,
      listCommentAuthorIds(written),
    );
    return {
      result: {
        comments: written,
        viewer: { viewerId: request.authorId.value, likedCommentIds, blockedAuthorIds },
      },
      activity: null,
    };
  }
}
