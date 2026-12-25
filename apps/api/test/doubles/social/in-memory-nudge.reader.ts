import type { NudgeDirection } from "@aido/api/vocabulary";

import {
  type ListNudgesParams,
  NudgeReaderPort,
} from "#api/modules/social/nudges/application/ports/nudge.reader.port";
import type { NudgeReadModel } from "#api/modules/social/nudges/application/read-models/nudge.read-model";
import type { NudgeId } from "#api/modules/social/nudges/domain/nudge-id.vo";
import type { Nudge } from "#api/modules/social/nudges/domain/nudge.aggregate";
import {
  type CursorPage,
  emptyCursorPage,
  toMappedCursorPage,
} from "#api/shared/application/cursor-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { compareCreatedOrder, type InMemoryNudgeRepository } from "./in-memory-nudge.repository.js";

// Drizzle 조회와 같은 순서로 같은 저장소 상태를 읽는다. 차단 제외는 실제 PostgreSQL integration에서 본다
export class InMemoryNudgeReader extends NudgeReaderPort {
  readonly #repository: InMemoryNudgeRepository;

  constructor(repository: InMemoryNudgeRepository) {
    super();
    this.#repository = repository;
  }

  async listReceived(params: ListNudgesParams): Promise<CursorPage<NudgeReadModel, number>> {
    return this.#listOwned(params, (nudge) => nudge.receiverId.equals(params.userId));
  }

  async listSent(params: ListNudgesParams): Promise<CursorPage<NudgeReadModel, number>> {
    return this.#listOwned(params, (nudge) => nudge.senderId.equals(params.userId));
  }

  async countReceived(userId: UserId): Promise<number> {
    return this.#repository.listAll().filter((nudge) => nudge.receiverId.equals(userId)).length;
  }

  async countSent(userId: UserId): Promise<number> {
    return this.#repository.listAll().filter((nudge) => nudge.senderId.equals(userId)).length;
  }

  async countUnreadReceived(userId: UserId): Promise<number> {
    return this.#repository
      .listAll()
      .filter((nudge) => nudge.receiverId.equals(userId) && nudge.readAt == null).length;
  }

  async findInteraction(nudgeId: NudgeId, viewerId: UserId): Promise<NudgeReadModel | null> {
    const nudge = this.#repository.listAll().find((candidate) => candidate.id.equals(nudgeId));
    if (nudge == null || !(nudge.senderId.equals(viewerId) || nudge.receiverId.equals(viewerId))) {
      return null;
    }
    return this.#toReadModel(nudge);
  }

  async listInteractions(params: {
    readonly viewerId: UserId;
    readonly direction: NudgeDirection;
    readonly afterNudgeId: NudgeId | null;
    readonly size: number;
  }): Promise<CursorPage<NudgeReadModel, number>> {
    const { viewerId, direction, afterNudgeId, size } = params;
    const rows = this.#repository
      .listAll()
      .filter((nudge) =>
        direction === "received"
          ? nudge.receiverId.equals(viewerId)
          : nudge.senderId.equals(viewerId),
      )
      .filter((nudge) => afterNudgeId == null || nudge.id.value < afterNudgeId.value)
      .toSorted((left, right) => right.id.value - left.id.value);
    return this.#toPage(rows, size);
  }

  #toPage(rows: readonly Nudge[], size: number): Promise<CursorPage<NudgeReadModel, number>> {
    return toMappedCursorPage({
      rows,
      size,
      toCursor: (nudge) => nudge.id.value,
      toItems: (pageRows) => pageRows.flatMap((nudge) => this.#toReadModel(nudge) ?? []),
    });
  }

  #listOwned(
    params: ListNudgesParams,
    isOwned: (nudge: Nudge) => boolean,
  ): Promise<CursorPage<NudgeReadModel, number>> {
    const all = this.#repository.listAll();
    const anchor =
      params.afterNudgeId == null
        ? null
        : all.find((nudge) => params.afterNudgeId != null && nudge.id.equals(params.afterNudgeId));
    if (params.afterNudgeId != null && anchor == null) {
      return Promise.resolve(emptyCursorPage(params.size));
    }
    const rows = all
      .filter(isOwned)
      .filter((nudge) => anchor == null || compareCreatedOrder(anchor, nudge) < 0)
      .toSorted(compareCreatedOrder);
    return this.#toPage(rows, params.size);
  }

  // 대상 할 일이 지워지면 콕도 함께 지워지는 외래 키와 같게, 할 일이 없는 콕은 내보내지 않는다
  #toReadModel(nudge: Nudge): NudgeReadModel | null {
    const todo = this.#repository.findTodo(nudge.todoId.value);
    if (todo == null) {
      return null;
    }
    const primitives = nudge.toPrimitives();
    return {
      ...primitives,
      sender: this.#repository.findUser(primitives.senderId),
      receiver: this.#repository.findUser(primitives.receiverId),
      todo: {
        id: todo.id,
        title: todo.title,
        completed: todo.completed,
        ownerId: todo.ownerId,
        visibility: todo.visibility,
      },
    };
  }
}
