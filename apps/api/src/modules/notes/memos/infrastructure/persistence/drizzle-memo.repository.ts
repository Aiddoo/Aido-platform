import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, count, desc, eq, getTableColumns, gte, lte, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  databaseConstraint,
  isUniqueConstraintViolation,
  requireRecord,
} from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { tupleLessThan } from "#api/platform/database/keyset";
import { memo as memoTable } from "#api/platform/database/schema/notes.schema";
import { nextSequenceValue } from "#api/platform/database/sequence";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import type { SortOrderShift } from "#api/shared/domain/services/contiguous-sort-order";

import { memoIdempotencyKeyTaken } from "../../application/memos.errors.js";
import {
  type MemoListStats,
  MemoRepositoryPort,
} from "../../application/ports/memo.repository.port.js";
import { MemoId } from "../../domain/memo-id.vo.js";
import type { Memo } from "../../domain/memo.aggregate.js";
import { toMemo, toMemoRow } from "./memo-row.mapper.js";

const IDEMPOTENCY_KEY_CONSTRAINT = "Memo_userId_idempotencyKey_key";
const anchor = alias(memoTable, "anchor");

@Injectable()
export class DrizzleMemoRepository implements MemoRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async nextId(): Promise<MemoId> {
    return MemoId.reconstitute(await nextSequenceValue(this.#db, memoTable.id));
  }

  async findByIdAndUserId(memoId: MemoId, userId: UserId): Promise<Memo | null> {
    const row = await this.#db.query.memo.findFirst({
      where: { id: memoId.value, userId: userId.value },
    });
    return row == null ? null : toMemo(row);
  }

  async findByIdempotencyKey(userId: UserId, idempotencyKey: string): Promise<Memo | null> {
    const row = await this.#db.query.memo.findFirst({
      where: { userId: userId.value, idempotencyKey },
    });
    return row == null ? null : toMemo(row);
  }

  async listByUserId(params: {
    readonly userId: UserId;
    readonly afterMemoId: MemoId | null;
    readonly limit: number;
  }): Promise<Memo[]> {
    const { userId, afterMemoId, limit } = params;
    const memos = this.#db.select(getTableColumns(memoTable)).from(memoTable);
    const page =
      afterMemoId == null
        ? memos
        : memos.innerJoin(
            anchor,
            and(
              eq(anchor.id, afterMemoId.value),
              eq(anchor.userId, memoTable.userId),
              tupleLessThan(
                [memoTable.isPinned, memoTable.sortOrder, memoTable.id],
                [anchor.isPinned, anchor.sortOrder, anchor.id],
              ),
            ),
          );

    const rows = await page
      .where(eq(memoTable.userId, userId.value))
      .orderBy(desc(memoTable.isPinned), desc(memoTable.sortOrder), desc(memoTable.id))
      .limit(limit);
    return rows.map(toMemo);
  }

  async getListStats(userId: UserId): Promise<MemoListStats> {
    const [result] = await this.#db
      .select({ count: count(), maxSortOrder: max(memoTable.sortOrder) })
      .from(memoTable)
      .where(eq(memoTable.userId, userId.value));
    return requireRecord(result);
  }

  async shiftSortOrders(
    userId: UserId,
    shift: SortOrderShift,
    now: Temporal.Instant,
  ): Promise<void> {
    await this.#db
      .update(memoTable)
      // 밀린 메모도 수정 시각이 바뀐다(옮기기 전 $onUpdate 동작). 앱 초안은 이 시각으로 낡음을 판단한다
      .set({ sortOrder: sql`${memoTable.sortOrder} + ${shift.delta}`, updatedAt: now })
      .where(
        and(
          eq(memoTable.userId, userId.value),
          gte(memoTable.sortOrder, shift.fromSortOrder),
          shift.toSortOrder == null ? undefined : lte(memoTable.sortOrder, shift.toSortOrder),
        ),
      );
  }

  async save(memo: Memo): Promise<void> {
    const row = toMemoRow(memo);
    try {
      await this.#db
        .insert(memoTable)
        .values(row)
        .onConflictDoUpdate({
          target: memoTable.id,
          set: {
            content: row.content,
            isPinned: row.isPinned,
            sortOrder: row.sortOrder,
            updatedAt: row.updatedAt,
          },
        });
    } catch (error) {
      if (
        isUniqueConstraintViolation(error) &&
        databaseConstraint(error) === IDEMPOTENCY_KEY_CONSTRAINT
      ) {
        throw memoIdempotencyKeyTaken();
      }
      throw error;
    }
  }

  async delete(memo: Memo): Promise<void> {
    const [deleted] = await this.#db
      .delete(memoTable)
      .where(eq(memoTable.id, memo.id.value))
      .returning({ id: memoTable.id });
    requireRecord(deleted);
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
