import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { NudgeThanksReaderPort } from "#api/modules/social/nudges/application/ports/nudge-thanks.reader.port";
import type { NudgeThanksCandidateQuery } from "#api/modules/social/nudges/application/ports/nudge.repository.port";
import type {
  NudgeInteractionTodoReadModel,
  NudgeThanksRecipientReadModel,
} from "#api/modules/social/nudges/application/read-models/nudge-interaction.read-model";
import type { NudgeId } from "#api/modules/social/nudges/domain/nudge-id.vo";
import type { Nudge } from "#api/modules/social/nudges/domain/nudge.aggregate";
import { type CursorPage, toMappedCursorPage } from "#api/shared/application/cursor-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { InMemoryNudgeRepository } from "./in-memory-nudge.repository.js";

// Drizzle 조회와 같은 순서로 같은 저장소 상태를 읽는다
export class InMemoryNudgeThanksReader extends NudgeThanksReaderPort {
  readonly #repository: InMemoryNudgeRepository;

  constructor(repository: InMemoryNudgeRepository) {
    super();
    this.#repository = repository;
  }

  async findInteractionTodo(
    todoId: TodoId,
    ownerId: UserId,
  ): Promise<NudgeInteractionTodoReadModel | null> {
    return this.#repository.findInteractionTodo(todoId.value, ownerId);
  }

  async findLastReceivedNudgeId(todoId: TodoId, receiverId: UserId): Promise<NudgeId | null> {
    const [last] = this.#repository
      .listAll()
      .filter((nudge) => nudge.todoId.equals(todoId) && nudge.receiverId.equals(receiverId))
      .toSorted((left, right) => right.id.value - left.id.value);
    return last?.id ?? null;
  }

  async countThankedRecipients(todoId: TodoId, receiverId: UserId): Promise<number> {
    return new Set(this.#thanked(todoId, receiverId).map((nudge) => nudge.senderId.value)).size;
  }

  async findLastThankedAt(todoId: TodoId, receiverId: UserId): Promise<Temporal.Instant | null> {
    const thankedAts = this.#thanked(todoId, receiverId)
      .flatMap((nudge) => nudge.thankedAt ?? [])
      .toSorted(Temporal.Instant.compare);
    return thankedAts.at(-1) ?? null;
  }

  async listAllThanksRecipients(
    query: NudgeThanksCandidateQuery,
  ): Promise<NudgeThanksRecipientReadModel[]> {
    return (await this.#repository.listThanksCandidates(query)).map((nudge) =>
      this.#toThanksRecipient(nudge),
    );
  }

  async listThanksRecipients(
    query: NudgeThanksCandidateQuery & {
      readonly afterNudgeId: NudgeId | null;
      readonly size: number;
    },
  ): Promise<CursorPage<NudgeThanksRecipientReadModel, number>> {
    const remaining = (await this.#repository.listThanksCandidates(query)).filter(
      (nudge) => query.afterNudgeId == null || nudge.id.value < query.afterNudgeId.value,
    );
    return toMappedCursorPage({
      rows: remaining,
      size: query.size,
      toCursor: (nudge) => nudge.id.value,
      toItems: (pageRows) => pageRows.map((nudge) => this.#toThanksRecipient(nudge)),
    });
  }

  async countThanksRecipients(query: NudgeThanksCandidateQuery): Promise<number> {
    return (await this.#repository.listThanksCandidates(query)).length;
  }

  #thanked(todoId: TodoId, receiverId: UserId): Nudge[] {
    return this.#repository
      .listAll()
      .filter(
        (nudge) =>
          nudge.todoId.equals(todoId) &&
          nudge.receiverId.equals(receiverId) &&
          nudge.thankedAt != null,
      );
  }

  #toThanksRecipient(nudge: Nudge): NudgeThanksRecipientReadModel {
    return { nudgeId: nudge.id.value, sender: this.#repository.findUser(nudge.senderId.value) };
  }
}
