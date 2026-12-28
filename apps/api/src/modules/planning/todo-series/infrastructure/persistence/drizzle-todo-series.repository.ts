import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, getColumns, gt, gte, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { chunk, omit } from "es-toolkit";

import { requireRecord } from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todoSeries } from "#api/platform/database/schema/index";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  DueTodoSeriesQuery,
  TodoSeriesRef,
  TodoSeriesRepositoryPort,
} from "../../application/ports/todo-series.repository.port.js";
import { TodoSeriesId } from "../../domain/todo-series-id.vo.js";
import type { TodoSeries } from "../../domain/todo-series.aggregate.js";
import { toTodoSeries, toTodoSeriesRow } from "./todo-series-row.mapper.js";

const segmentUpdates = omit(getColumns(alias(todoSeries, "excluded")), [
  "id",
  "originSeriesId",
  "userId",
  "createdAt",
]);
// 종료한 구간은 사용자별 활성 규칙 한도에 포함되지 않는다. 긴 이력도 바인드 한도 안에 둔다.
const SEGMENTS_PER_WRITE = 500;

@Injectable()
export class DrizzleTodoSeriesRepository implements TodoSeriesRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  readonly #clock: ClockPort;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>, clock: ClockPort) {
    this.#transactionHost = transactionHost;
    this.#clock = clock;
  }

  async findByIdAndUserId(id: TodoSeriesId, userId: UserId): Promise<TodoSeries | null> {
    const row = await this.#db.query.todoSeries.findFirst({
      where: { id: id.value, userId: userId.value },
    });
    return row == null ? null : toTodoSeries(row);
  }

  async lockForUpdate(
    id: TodoSeriesId,
    options: { readonly skipLocked: boolean } = { skipLocked: false },
  ): Promise<TodoSeries | null> {
    const query = this.#db.select().from(todoSeries).where(eq(todoSeries.id, id.value));
    const [row] = await (options.skipLocked
      ? query.for("update", { skipLocked: true })
      : query.for("update"));
    return row == null ? null : toTodoSeries(row);
  }

  async insert(series: TodoSeries): Promise<void> {
    await this.#db
      .insert(todoSeries)
      .values({ ...toTodoSeriesRow(series), updatedAt: series.updatedAt });
  }

  async save(series: TodoSeries): Promise<void> {
    const { id, userId: _userId, createdAt: _createdAt, ...values } = toTodoSeriesRow(series);
    const updated = await this.#db
      .update(todoSeries)
      .set({ ...values, updatedAt: this.#clock.now() })
      .where(eq(todoSeries.id, id))
      .returning({ id: todoSeries.id });
    requireRecord(updated[0]);
  }

  async saveLockedSegments(segments: readonly TodoSeries[]): Promise<void> {
    const [first] = segments;
    if (first == null) {
      return;
    }
    if (segments.length === 1) {
      return this.save(first);
    }

    // 행 잠금이 삭제를 막는다. 새로 분할한 구간은 이 경로로 보내지 않고 insert로 만든다.
    const updatedAt = this.#clock.now();
    for (const batch of chunk(segments, SEGMENTS_PER_WRITE)) {
      await this.#db
        .insert(todoSeries)
        .values(batch.map((segment) => ({ ...toTodoSeriesRow(segment), updatedAt })))
        .onConflictDoUpdate({ target: todoSeries.id, set: segmentUpdates });
    }
  }

  async lockFamilyIds(
    userId: UserId,
    originSeriesId: TodoSeriesId,
  ): Promise<readonly TodoSeriesId[]> {
    const rows = await this.#db
      .select({ id: todoSeries.id })
      .from(todoSeries)
      .where(
        and(
          eq(todoSeries.userId, userId.value),
          eq(todoSeries.originSeriesId, originSeriesId.value),
        ),
      )
      .orderBy(asc(todoSeries.id))
      .for("update");
    return rows.map((row) => TodoSeriesId.reconstitute(row.id));
  }

  async lockFollowingSegments(series: TodoSeries): Promise<readonly TodoSeries[]> {
    const rows = await this.#db
      .select()
      .from(todoSeries)
      .where(
        and(
          eq(todoSeries.userId, series.userId.value),
          eq(todoSeries.originSeriesId, series.originSeriesId.value),
          gte(todoSeries.startDate, series.startDate),
          ne(todoSeries.id, series.id.value),
        ),
      )
      .orderBy(asc(todoSeries.id))
      .for("update");
    return rows.map(toTodoSeries);
  }

  async deleteMany(ids: readonly TodoSeriesId[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await this.#db.delete(todoSeries).where(
      inArray(
        todoSeries.id,
        ids.map((id) => id.value),
      ),
    );
  }

  countActiveByUserId(userId: UserId): Promise<number> {
    return this.#db.$count(
      todoSeries,
      and(eq(todoSeries.userId, userId.value), isNotNull(todoSeries.nextOccurrenceDate)),
    );
  }

  async existsActiveByUserId(userId: UserId): Promise<boolean> {
    const row = await this.#db.query.todoSeries.findFirst({
      columns: { id: true },
      where: { userId: userId.value, nextOccurrenceDate: { isNotNull: true } },
    });
    return row != null;
  }

  async updateTimezoneByUserId(userId: UserId, timezone: string): Promise<number> {
    const updated = await this.#db
      .update(todoSeries)
      .set({ timezone, updatedAt: this.#clock.now() })
      .where(and(eq(todoSeries.userId, userId.value), ne(todoSeries.timezone, timezone)))
      .returning({ id: todoSeries.id });
    return updated.length;
  }

  async listDueBatch(query: DueTodoSeriesQuery): Promise<readonly TodoSeriesRef[]> {
    const rows = await this.#db
      .select({ id: todoSeries.id, userId: todoSeries.userId })
      .from(todoSeries)
      .where(
        and(
          isNotNull(todoSeries.nextOccurrenceDate),
          lte(todoSeries.nextOccurrenceDate, query.through),
          query.afterId == null ? undefined : gt(todoSeries.id, query.afterId.value),
        ),
      )
      .orderBy(asc(todoSeries.id))
      .limit(query.limit);
    return rows.map((row) => ({
      id: TodoSeriesId.reconstitute(row.id),
      userId: UserId.reconstitute(row.userId),
    }));
  }

  async listIdsBehind(
    userId: UserId,
    through: Temporal.PlainDate,
  ): Promise<readonly TodoSeriesId[]> {
    const rows = await this.#db
      .select({ id: todoSeries.id })
      .from(todoSeries)
      .where(and(eq(todoSeries.userId, userId.value), lte(todoSeries.nextOccurrenceDate, through)));
    return rows.map((row) => TodoSeriesId.reconstitute(row.id));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
