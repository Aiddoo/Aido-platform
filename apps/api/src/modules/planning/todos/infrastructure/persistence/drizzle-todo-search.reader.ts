import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gte, ilike, lt, sql } from "drizzle-orm";
import { match } from "ts-pattern";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { tupleLessThan } from "#api/platform/database/keyset";
import { todo, todoSeries } from "#api/platform/database/schema/index";
import { containsPattern } from "#api/platform/database/utils/like-pattern";

import type {
  TodoSearchQuery,
  TodoSearchReaderPort,
} from "../../application/ports/todo-search.reader.port.js";
import { TodoId } from "../../domain/todo-id.vo.js";

@Injectable()
export class DrizzleTodoSearchReader implements TodoSearchReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async search(query: TodoSearchQuery): Promise<TodoId[]> {
    return match(query.sort)
      .with("LATEST", () => this.#searchLatest(query))
      .with("SCHEDULED_DATE", () => this.#searchByScheduledDate(query))
      .exhaustive();
  }

  async #searchLatest(query: TodoSearchQuery): Promise<TodoId[]> {
    const { cursor, limit } = query;
    const representative = this.#representatives(query);
    const rows = await this.#db
      .select({ id: representative.id })
      .from(representative)
      .where(cursor == null ? undefined : lt(representative.id, cursor))
      .orderBy(desc(representative.id))
      .limit(limit);
    return rows.map((row) => TodoId.reconstitute(row.id));
  }

  async #searchByScheduledDate(query: TodoSearchQuery): Promise<TodoId[]> {
    const { userId, cursor, limit } = query;
    const anchor =
      cursor == null
        ? undefined
        : await this.#db.query.todo.findFirst({
            columns: { id: true, startDate: true },
            where: { id: cursor, userId: userId.value },
          });
    if (cursor != null && anchor == null) {
      return [];
    }
    const representative = this.#representatives(query);
    const rows = await this.#db
      .select({ id: representative.id })
      .from(representative)
      .where(
        anchor == null
          ? undefined
          : tupleLessThan(
              [representative.startDate, representative.id],
              [anchor.startDate, anchor.id],
            ),
      )
      .orderBy(desc(representative.startDate), desc(representative.id))
      .limit(limit);
    return rows.map((row) => TodoId.reconstitute(row.id));
  }

  #representatives({ userId, term, today }: TodoSearchQuery) {
    // 이후 수정으로 나뉜 구간은 원본 id가 같고 사용자에게 반복 하나다. 규칙 행이 없는 옛 묶음은 seriesId로 묶는다
    const repeatKey = sql`coalesce(${todoSeries.originSeriesId}, ${todo.seriesId}, ${todo.id}::text)`;
    const daysFromToday = sql`abs(${todo.startDate} - ${sql.param(today, todo.startDate)}::date)`;
    // 커서를 접기 전에 걸면 앞 쪽에 나온 반복이 다른 회차로 다시 나온다. 대표를 먼저 고르고 그 위에 커서를 건다
    return this.#db
      .selectDistinctOn([repeatKey], { id: todo.id, startDate: todo.startDate })
      .from(todo)
      .leftJoin(todoSeries, eq(todo.seriesId, todoSeries.id))
      .where(and(eq(todo.userId, userId.value), ilike(todo.title, containsPattern(term.value))))
      .orderBy(repeatKey, desc(gte(todo.startDate, today)), asc(daysFromToday), desc(todo.id))
      .as("representative");
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
