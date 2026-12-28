import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  TodoBriefReaderPort,
  type TodoId,
} from "#api/modules/planning/todos/planning-todos-queries.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { nudge as nudgeTable } from "#api/platform/database/schema/index";
import { nextSequenceValue } from "#api/platform/database/sequence";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { DailySendWindow } from "../../../shared/domain/daily-send-window.domain-service.js";
import type {
  NudgeRepositoryPort,
  NudgeThanksCandidateQuery,
} from "../../application/ports/nudge.repository.port.js";
import type { NudgeInteractionTodoReadModel } from "../../application/read-models/nudge-interaction.read-model.js";
import { NudgeId } from "../../domain/nudge-id.vo.js";
import type { NudgeTargetTodo } from "../../domain/nudge-target-todo.vo.js";
import type { Nudge } from "../../domain/nudge.aggregate.js";
import { listThanksCandidateIds } from "./drizzle-nudge-thanks.reader.js";
import {
  toNudge,
  toNudgeInteractionTodoReadModel,
  toNudgeRow,
  toNudgeTargetTodo,
} from "./nudge-row.mapper.js";

const excluded = alias(nudgeTable, "excluded");

@Injectable()
export class DrizzleNudgeRepository implements NudgeRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #todoBriefReader: TodoBriefReaderPort;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    todoBriefReader: TodoBriefReaderPort,
  ) {
    this.#transactionHost = transactionHost;
    this.#todoBriefReader = todoBriefReader;
  }

  async nextId(): Promise<NudgeId> {
    return NudgeId.reconstitute(await nextSequenceValue(this.#db, nudgeTable.id));
  }

  async findById(nudgeId: NudgeId): Promise<Nudge | null> {
    const row = await this.#db.query.nudge.findFirst({ where: { id: nudgeId.value } });
    return row == null ? null : toNudge(row);
  }

  async findLastSentForTodo(senderId: UserId, todoId: TodoId): Promise<Nudge | null> {
    const row = await this.#db.query.nudge.findFirst({
      where: { senderId: senderId.value, todoId: todoId.value },
      orderBy: { createdAt: "desc" },
    });
    return row == null ? null : toNudge(row);
  }

  async findLastSentTo(senderId: UserId, receiverId: UserId): Promise<Nudge | null> {
    const row = await this.#db.query.nudge.findFirst({
      where: { senderId: senderId.value, receiverId: receiverId.value },
      orderBy: { createdAt: "desc" },
    });
    return row == null ? null : toNudge(row);
  }

  countSentBetween(
    senderId: UserId,
    window: Pick<DailySendWindow, "startsAt" | "endsAt">,
  ): Promise<number> {
    return this.#db.$count(
      nudgeTable,
      and(
        eq(nudgeTable.senderId, senderId.value),
        gte(nudgeTable.createdAt, window.startsAt),
        lt(nudgeTable.createdAt, window.endsAt),
      ),
    );
  }

  async listThanksCandidates(query: NudgeThanksCandidateQuery): Promise<Nudge[]> {
    const ids = await listThanksCandidateIds({
      db: this.#db,
      todoBriefReader: this.#todoBriefReader,
      query,
    });
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.#db.query.nudge.findMany({
      where: { id: { in: ids } },
      orderBy: { id: "desc" },
    });
    return rows.map(toNudge);
  }

  async save(nudge: Nudge): Promise<void> {
    await this.saveAll([nudge]);
  }

  async saveAll(nudges: readonly Nudge[]): Promise<void> {
    if (nudges.length === 0) {
      return;
    }
    await this.#db
      .insert(nudgeTable)
      .values(nudges.map(toNudgeRow))
      .onConflictDoUpdate({
        target: nudgeTable.id,
        set: {
          // 읽음과 감사는 처음 남긴 시각을 보존하고 답장만 최신 값으로 바꾼다.
          readAt: sql`coalesce(${nudgeTable.readAt}, ${excluded.readAt})`,
          thankedAt: sql`coalesce(${nudgeTable.thankedAt}, ${excluded.thankedAt})`,
          replyKind: excluded.replyKind,
          repliedAt: excluded.repliedAt,
          replyUpdatedAt: excluded.replyUpdatedAt,
        },
      });
  }

  async findTargetTodo(todoId: TodoId): Promise<NudgeTargetTodo | null> {
    const [todo] = await this.#todoBriefReader.listByIds([todoId]);
    return todo == null ? null : toNudgeTargetTodo(todo);
  }

  async lockInteractionTodo(
    todoId: TodoId,
    ownerId: UserId,
  ): Promise<NudgeInteractionTodoReadModel | null> {
    const todo = await this.#todoBriefReader.lockOwnedTodo(todoId, ownerId);
    return todo == null ? null : toNudgeInteractionTodoReadModel(todo);
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
