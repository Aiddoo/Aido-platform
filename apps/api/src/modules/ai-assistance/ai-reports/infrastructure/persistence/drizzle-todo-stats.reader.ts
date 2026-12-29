import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { count, type SQL, sql } from "drizzle-orm";

import { todoCategoriesOf } from "#api/modules/planning/todo-categories/planning-todo-categories-persistence.public";
import { todosStartingBetween } from "#api/modules/planning/todos/planning-todos-persistence.public";
import type { Database, DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import {
  PostgresTimezoneReader,
  resolvePostgresTimezone,
} from "#api/platform/database/postgres-timezone.reader";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { localDateIn, resolveDateBoundaryTimezone } from "#api/shared/domain/time/timezone-name";

import { TodoStatsReaderPort } from "../../application/ports/todo-stats.reader.port.js";
import type {
  ActivityPeriod,
  AggregateParams,
  AggregationInputs,
} from "../../domain/ai-reports.constants.js";
import { toAggregationInputs } from "./report-aggregation.mapper.js";

function todosInPeriod({ userId, startDate, endDate, timezone }: ActivityPeriod) {
  return todosStartingBetween(
    UserId.reconstitute(userId),
    localDateIn(instantFromDate(startDate), timezone),
    localDateIn(instantFromDate(endDate), timezone),
  );
}

type PeriodTodos = ReturnType<typeof todosInPeriod>;

function completionHour(todos: PeriodTodos, timezone: string, databaseTimezone: string | null) {
  // completedAt은 UTC 벽시계로 저장된 timestamp(3)이다. 변환은 당일의 실제 오프셋을 따른다.
  if (databaseTimezone != null) {
    return sql<number | null>`case when ${todos.completed}
      then extract(hour from ${todos.completedAt} at time zone 'UTC' at time zone ${databaseTimezone})::int end`;
  }

  // DB와 이름 해석이 다를 수 있으면 같은 순간끼리만 묶고 서버의 날짜 경계와 같은 규칙으로 환산한다.
  return sql<number | null>`case when ${todos.completed}
    then (extract(epoch from ${todos.completedAt}) * 1000)::bigint end`.mapWith(
    (value): number | null =>
      value == null
        ? null
        : Temporal.Instant.fromEpochMilliseconds(Number(value)).toZonedDateTimeISO(timezone).hour,
  );
}

function selectDailyCounts(db: Database, todos: PeriodTodos, hour: SQL<number | null>) {
  const hours = db
    .select({
      startDate: todos.startDate,
      completed: todos.completed,
      hour: hour.as("completion_hour"),
    })
    .from(todos)
    .as("daily_hours");

  return db
    .select({
      startDate: hours.startDate,
      completed: hours.completed,
      hour: hours.hour,
      count: count(),
    })
    .from(hours)
    .groupBy(hours.startDate, hours.completed, hours.hour);
}

function selectPreviousCounts(db: Database, todos: PeriodTodos) {
  return db
    .select({ completed: todos.completed, count: count() })
    .from(todos)
    .groupBy(todos.completed);
}

function selectCategoryCounts(db: Database, todos: PeriodTodos) {
  return db
    .select({ categoryId: todos.categoryId, completed: todos.completed, count: count() })
    .from(todos)
    .groupBy(todos.categoryId, todos.completed);
}

@Injectable()
export class DrizzleTodoStatsReader extends TodoStatsReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #timezones: PostgresTimezoneReader;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    timezones: PostgresTimezoneReader,
  ) {
    super();
    this.#transactionHost = transactionHost;
    this.#timezones = timezones;
  }

  async fetchAggregationInputs(params: AggregateParams): Promise<AggregationInputs> {
    const { userId, prevStartDate, prevEndDate } = params;
    const current = todosInPeriod(params);
    const previous = todosInPeriod({ ...params, startDate: prevStartDate, endDate: prevEndDate });
    const timezone = resolveDateBoundaryTimezone(params.timezone);
    const databaseTimezone =
      timezone === "UTC"
        ? timezone
        : resolvePostgresTimezone(timezone, await this.#timezones.listAvailableTimezones());

    const readCounts = async () => {
      const db = this.#transactionHost.tx;
      const daily = await selectDailyCounts(
        db,
        current,
        completionHour(current, timezone, databaseTimezone),
      );
      const previousCounts = await selectPreviousCounts(db, previous);
      const byCategory = await selectCategoryCounts(db, current);
      const categories = await db.select().from(todoCategoriesOf(UserId.reconstitute(userId)));
      return { daily, previous: previousCounts, byCategory, categories };
    };

    // 집계 중에 체크해도 날짜별 합계와 카테고리별 합계는 같은 시점을 본다. 진행 중인 쓰기에서는 그 트랜잭션을 따른다.
    const rows = this.#transactionHost.isTransactionActive()
      ? await readCounts()
      : await this.#transactionHost.withTransaction(
          { isolationLevel: "repeatable read", accessMode: "read only" },
          readCounts,
        );
    return toAggregationInputs(rows);
  }

  async hasActivity(period: ActivityPeriod): Promise<boolean> {
    const todos = todosInPeriod(period);
    const [first] = await this.#transactionHost.tx
      .select({ startDate: todos.startDate })
      .from(todos)
      .limit(1);
    return first != null;
  }
}
