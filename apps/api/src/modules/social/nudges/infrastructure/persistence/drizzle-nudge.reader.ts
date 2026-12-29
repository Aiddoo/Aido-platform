import type { NudgeDirection } from "@aido/api/vocabulary";
import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { keyBy, uniq } from "es-toolkit";

import {
  UserBriefReaderPort,
  type UserBriefReadModel,
} from "#api/modules/identity/users/identity-users.public";
import {
  TodoBriefReaderPort,
  type TodoBriefReadModel,
  TodoId,
} from "#api/modules/planning/todos/planning-todos-queries.public";
import { hasNoBlockWith } from "#api/modules/social/user-blocks/social-user-blocks-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { tupleLessThan } from "#api/platform/database/keyset";
import { nudge as nudgeTable } from "#api/platform/database/schema/index";
import {
  type CursorPage,
  emptyCursorPage,
  toMappedCursorPage,
} from "#api/shared/application/cursor-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  ListNudgesParams,
  NudgeReaderPort,
} from "../../application/ports/nudge.reader.port.js";
import type { NudgeReadModel } from "../../application/read-models/nudge.read-model.js";
import type { NudgeId } from "../../domain/nudge-id.vo.js";
import { toNudgeReadModel } from "./nudge-row.mapper.js";

type NudgeRow = typeof nudgeTable.$inferSelect;

// 콕 행은 이 Context에서 읽고, 보낸·받은 사람과 할 일은 identity·planning 조회 포트로 한 번씩 붙인다
@Injectable()
export class DrizzleNudgeReader implements NudgeReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #userBriefReader: UserBriefReaderPort;
  readonly #todoBriefReader: TodoBriefReaderPort;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    userBriefReader: UserBriefReaderPort,
    todoBriefReader: TodoBriefReaderPort,
  ) {
    this.#transactionHost = transactionHost;
    this.#userBriefReader = userBriefReader;
    this.#todoBriefReader = todoBriefReader;
  }

  listReceived(params: ListNudgesParams): Promise<CursorPage<NudgeReadModel, number>> {
    return this.#listOwned(params, "received");
  }

  listSent(params: ListNudgesParams): Promise<CursorPage<NudgeReadModel, number>> {
    return this.#listOwned(params, "sent");
  }

  countReceived(userId: UserId): Promise<number> {
    return this.#db.$count(
      nudgeTable,
      and(
        eq(nudgeTable.receiverId, userId.value),
        hasNoBlockWith(nudgeTable.senderId, userId.value),
      ),
    );
  }

  countSent(userId: UserId): Promise<number> {
    return this.#db.$count(
      nudgeTable,
      and(
        eq(nudgeTable.senderId, userId.value),
        hasNoBlockWith(nudgeTable.receiverId, userId.value),
      ),
    );
  }

  countUnreadReceived(userId: UserId): Promise<number> {
    return this.#db.$count(
      nudgeTable,
      and(
        eq(nudgeTable.receiverId, userId.value),
        isNull(nudgeTable.readAt),
        hasNoBlockWith(nudgeTable.senderId, userId.value),
      ),
    );
  }

  async findInteraction(nudgeId: NudgeId, viewerId: UserId): Promise<NudgeReadModel | null> {
    const row = await this.#db.query.nudge.findFirst({
      where: {
        id: nudgeId.value,
        OR: [
          {
            receiverId: viewerId.value,
            RAW: (table) => hasNoBlockWith(table.senderId, viewerId.value),
          },
          {
            senderId: viewerId.value,
            RAW: (table) => hasNoBlockWith(table.receiverId, viewerId.value),
          },
        ],
      },
    });
    if (row == null) {
      return null;
    }
    const [interaction] = await this.#toNudgeReadModels([row]);
    return interaction ?? null;
  }

  async listInteractions(params: {
    readonly viewerId: UserId;
    readonly direction: NudgeDirection;
    readonly afterNudgeId: NudgeId | null;
    readonly size: number;
  }): Promise<CursorPage<NudgeReadModel, number>> {
    const { viewerId, direction, afterNudgeId, size } = params;
    const rows = await this.#db.query.nudge.findMany({
      where: {
        ...(direction === "received"
          ? { receiverId: viewerId.value }
          : { senderId: viewerId.value }),
        RAW: (table) =>
          hasNoBlockWith(
            direction === "received" ? table.senderId : table.receiverId,
            viewerId.value,
          ),
        ...(afterNudgeId != null && { id: { lt: afterNudgeId.value } }),
      },
      orderBy: { id: "desc" },
      limit: size + 1,
    });
    return toMappedCursorPage({
      rows,
      size,
      toCursor: (row) => row.id,
      toItems: (pageRows) => this.#toNudgeReadModels(pageRows),
    });
  }

  async #listOwned(
    params: ListNudgesParams,
    direction: NudgeDirection,
  ): Promise<CursorPage<NudgeReadModel, number>> {
    const { userId, afterNudgeId, size } = params;
    const owner =
      direction === "received" ? { receiverId: userId.value } : { senderId: userId.value };
    // 커서는 콕 id 하나라 그 콕의 생성 시각을 먼저 읽어 (createdAt, id) 경계를 만든다
    const anchor =
      afterNudgeId == null
        ? null
        : await this.#db.query.nudge.findFirst({
            columns: { id: true, createdAt: true },
            where: { id: afterNudgeId.value, ...owner },
          });
    if (afterNudgeId != null && anchor == null) {
      return emptyCursorPage(size);
    }

    const rows = await this.#db.query.nudge.findMany({
      where: {
        ...owner,
        AND: [
          {
            RAW: (table) =>
              hasNoBlockWith(
                direction === "received" ? table.senderId : table.receiverId,
                userId.value,
              ),
          },
          ...(anchor == null
            ? []
            : [
                {
                  RAW: (table: typeof nudgeTable) =>
                    tupleLessThan([table.createdAt, table.id], [anchor.createdAt, anchor.id]),
                },
              ]),
        ],
      },
      orderBy: { createdAt: "desc", id: "desc" },
      limit: size + 1,
    });
    return toMappedCursorPage({
      rows,
      size,
      toCursor: (row) => row.id,
      toItems: (pageRows) => this.#toNudgeReadModels(pageRows),
    });
  }

  async #toNudgeReadModels(rows: readonly NudgeRow[]): Promise<NudgeReadModel[]> {
    const users = await this.#findUsers(rows.flatMap((row) => [row.senderId, row.receiverId]));
    const todos = await this.#findTodos(rows.map((row) => row.todoId));
    // 사람·할 일은 FK로 지워지면 콕도 함께 지워진다. 그 사이에 사라진 행은 목록에서 뺀다
    return rows.flatMap((row) => {
      const sender = users[row.senderId];
      const receiver = users[row.receiverId];
      const todo = todos[row.todoId];
      if (sender == null || receiver == null || todo == null) {
        return [];
      }
      return [toNudgeReadModel(row, { sender, receiver, todo })];
    });
  }

  async #findUsers(userIds: readonly string[]): Promise<Record<string, UserBriefReadModel>> {
    const briefs = await this.#userBriefReader.listByUserIds(
      uniq(userIds).map((userId) => UserId.reconstitute(userId)),
    );
    return keyBy(briefs, (brief) => brief.userId.value);
  }

  async #findTodos(todoIds: readonly number[]): Promise<Record<number, TodoBriefReadModel>> {
    const todos = await this.#todoBriefReader.listByIds(
      uniq(todoIds).map((todoId) => TodoId.reconstitute(todoId)),
    );
    return keyBy(todos, (todo) => todo.todoId.value);
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
