import { match } from "ts-pattern";

import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { MutualFriendReaderPort } from "#api/modules/social/friendships/social-friendships.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { NudgeId } from "../../domain/nudge-id.vo.js";
import { decideNudgeThanksPreviewScope } from "../../domain/nudge-interaction.domain-service.js";
import {
  nudgeInteractionDisabled,
  nudgeInteractionNotFound,
  thanksTodoNotFound,
} from "../nudges.errors.js";
import type { NudgeInteractionConfigPort } from "../ports/nudge-interaction-config.port.js";
import type { NudgeThanksReaderPort } from "../ports/nudge-thanks.reader.port.js";
import type { NudgeReaderPort } from "../ports/nudge.reader.port.js";
import type { NudgeThanksPreviewReadModel } from "../read-models/nudge-interaction.read-model.js";

const EMPTY_PAGINATION = { totalRecipients: 0, nextCursor: null, hasNext: false } as const;

export interface GetNudgeThanksPreviewQuery {
  readonly userId: string;
  readonly todoId: number;
  readonly limit?: number;
  readonly cursor?: number;
  readonly throughNudgeId?: number;
}

export interface GetNudgeThanksPreviewDependencies {
  readonly nudgeReader: Pick<NudgeReaderPort, "findInteraction">;
  readonly thanksReader: Pick<
    NudgeThanksReaderPort,
    | "findInteractionTodo"
    | "findLastReceivedNudgeId"
    | "countThankedRecipients"
    | "findLastThankedAt"
    | "listAllThanksRecipients"
    | "listThanksRecipients"
    | "countThanksRecipients"
  >;
  readonly interactionConfig: NudgeInteractionConfigPort;
  readonly mutualFriendReader: Pick<MutualFriendReaderPort, "getCurrentMutualFriendIds">;
}

interface ThanksPreviewTarget {
  readonly ownerId: UserId;
  readonly todoId: TodoId;
  readonly canListRecipients: boolean;
}

export class GetNudgeThanksPreviewUseCase {
  readonly #dependencies: GetNudgeThanksPreviewDependencies;

  constructor(dependencies: GetNudgeThanksPreviewDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetNudgeThanksPreviewQuery): Promise<NudgeThanksPreviewReadModel> {
    const { thanksReader, interactionConfig } = this.#dependencies;
    if (!interactionConfig.isEnabled) {
      throw nudgeInteractionDisabled();
    }
    const ownerId = UserId.reconstitute(query.userId);
    const todoId = TodoId.reconstitute(query.todoId);
    const todo = await thanksReader.findInteractionTodo(todoId, ownerId);
    if (todo == null) {
      throw thanksTodoNotFound();
    }

    const scope = decideNudgeThanksPreviewScope({
      isTodoCompleted: todo.completed,
      todoVisibility: todo.visibility,
    });
    return match(scope)
      .with("none", () => emptyThanksPreview(query.todoId))
      .with("summary", () => this.#preview(query, { ownerId, todoId, canListRecipients: false }))
      .with("recipients", () => this.#preview(query, { ownerId, todoId, canListRecipients: true }))
      .exhaustive();
  }

  async #preview(
    query: GetNudgeThanksPreviewQuery,
    { ownerId, todoId, canListRecipients }: ThanksPreviewTarget,
  ): Promise<NudgeThanksPreviewReadModel> {
    const { nudgeReader, thanksReader, mutualFriendReader } = this.#dependencies;
    // 다음 페이지는 첫 미리보기 시점의 마지막 콕까지만 보여 그 사이 새 콕이 끼어들지 않게 한다
    if (query.throughNudgeId != null) {
      const cutoff = await nudgeReader.findInteraction(
        NudgeId.reconstitute(query.throughNudgeId),
        ownerId,
      );
      if (cutoff == null || cutoff.todoId !== query.todoId || cutoff.receiverId !== query.userId) {
        throw nudgeInteractionNotFound();
      }
    }
    const [throughNudgeId, thankedRecipientCount, lastThankedAt] = await Promise.all([
      query.throughNudgeId == null
        ? thanksReader.findLastReceivedNudgeId(todoId, ownerId)
        : NudgeId.reconstitute(query.throughNudgeId),
      thanksReader.countThankedRecipients(todoId, ownerId),
      thanksReader.findLastThankedAt(todoId, ownerId),
    ]);
    const preview = { todoId: query.todoId, thankedRecipientCount, lastThankedAt };
    if (throughNudgeId == null || !canListRecipients) {
      return {
        ...preview,
        throughNudgeId: throughNudgeId?.value ?? null,
        recipients: [],
        pagination: EMPTY_PAGINATION,
      };
    }

    const friendIds = await mutualFriendReader.getCurrentMutualFriendIds(ownerId);
    const candidateQuery = {
      ownerId,
      todoId,
      throughNudgeId,
      friendIds,
    };
    if (query.limit == null) {
      const recipients = await thanksReader.listAllThanksRecipients(candidateQuery);
      return {
        ...preview,
        throughNudgeId: throughNudgeId.value,
        recipients: recipients.map((recipient) => recipient.sender),
        pagination: null,
      };
    }

    const [page, totalRecipients] = await Promise.all([
      thanksReader.listThanksRecipients({
        ...candidateQuery,
        afterNudgeId: query.cursor == null ? null : NudgeId.reconstitute(query.cursor),
        size: query.limit,
      }),
      thanksReader.countThanksRecipients(candidateQuery),
    ]);
    return {
      ...preview,
      throughNudgeId: throughNudgeId.value,
      recipients: page.items.map((recipient) => recipient.sender),
      pagination: {
        totalRecipients,
        nextCursor: page.pagination.nextCursor,
        hasNext: page.pagination.hasNext,
      },
    };
  }
}

// 응답 모양은 콕을 받지 않은 할 일의 미리보기와 같아 출시 앱이 아무것도 그리지 않는다
function emptyThanksPreview(todoId: number): NudgeThanksPreviewReadModel {
  return {
    todoId,
    throughNudgeId: null,
    recipients: [],
    pagination: EMPTY_PAGINATION,
    thankedRecipientCount: 0,
    lastThankedAt: null,
  };
}
