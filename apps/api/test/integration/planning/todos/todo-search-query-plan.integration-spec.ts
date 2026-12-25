import { sql } from "drizzle-orm";
import { chunk, omit } from "es-toolkit";

import { TodoSearchTerm } from "#api/modules/planning/todos/domain/todo-search-term.vo";
import { DrizzleTodoSearchReader } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-search.reader";
import { todo, todoCategory, todoSeries, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const TODAY = Temporal.PlainDate.from("2026-11-10");
const OTHER_USER_COUNT = 100;
const OTHER_USER_TODO_COUNT = 400;
const SINGLE_TODO_COUNT = 3000;
const SERIES_COUNT = 40;
const OCCURRENCES_PER_SERIES = 100;
const INSERT_CHUNK = 2000;

interface CapturedStatement {
  readonly query: string;
  readonly params: unknown[];
}

// 할 일 7천 개를 가진 사용자가 4만 7천 행 테이블에서 찾는다. Reader가 보낸 SQL 그대로 EXPLAIN한다
describe("할 일 검색 실행 계획 (실제 PostgreSQL)", () => {
  const captured: CapturedStatement[] = [];
  const database = new TestDatabase({
    createClient: (connectionUri) =>
      createTestClient(connectionUri, {}, (query, params) => {
        captured.push({ query, params });
      }),
  });
  let client: TestDatabaseClient;
  const userIds = Array.from(
    { length: OTHER_USER_COUNT + 1 },
    (_, index) => `csearchuser${String(index).padStart(14, "0")}`,
  );
  const [targetUserId = ""] = userIds;

  beforeAll(async () => {
    client = await database.start();
    await database.cleanup();
    await seed();
    await client.execute(sql`ANALYZE`);
  }, 120_000);

  afterAll(async () => {
    await database.cleanup();
    await database.stop();
  });

  async function seed(): Promise<void> {
    await client.insert(user).values(
      userIds.map((id, index) =>
        createUserRowFixture({
          id,
          email: `search-plan-${index}@example.com`,
          userTag: `SP${String(index).padStart(6, "0")}`,
        }),
      ),
    );
    const categories = await client
      .insert(todoCategory)
      .values(userIds.map((userId) => omit(createTodoCategoryRowFixture({ userId }), ["id"])))
      .returning({ id: todoCategory.id, userId: todoCategory.userId });
    const categoryIdByUser = new Map(categories.map((row) => [row.userId, row.id]));
    const rowOf = (userId: string, title: string, day: number) =>
      omit(
        createTodoRowFixture({
          userId,
          categoryId: categoryIdByUser.get(userId),
          title,
          startDate: TODAY.add({ days: day - 50 }),
        }),
        ["id"],
      );
    const seriesIds = Array.from({ length: SERIES_COUNT }, (_, index) => `search-series-${index}`);
    await client.insert(todoSeries).values(
      seriesIds.map((id) => ({
        id,
        originSeriesId: id,
        userId: targetUserId,
        categoryId: categoryIdByUser.get(targetUserId) ?? 0,
        title: "주간 회의",
        timezone: "Asia/Seoul",
        repeatFrequency: "DAILY" as const,
        startDate: TODAY,
        updatedAt: nowInstant(),
      })),
    );
    const rows = [
      ...userIds
        .slice(1)
        .flatMap((userId) =>
          Array.from({ length: OTHER_USER_TODO_COUNT }, (_, index) =>
            rowOf(userId, `회의 준비 ${index}`, index % 100),
          ),
        ),
      ...Array.from({ length: SINGLE_TODO_COUNT }, (_, index) =>
        rowOf(targetUserId, index % 20 === 0 ? `회의 ${index}` : `장보기 ${index}`, index % 100),
      ),
      ...seriesIds.flatMap((seriesId) =>
        Array.from({ length: OCCURRENCES_PER_SERIES }, (_, index) => ({
          ...rowOf(targetUserId, "주간 회의", index),
          seriesId,
          occurrenceDate: TODAY.add({ days: index - 50 }),
        })),
      ),
    ];
    for (const inserted of chunk(rows, INSERT_CHUNK)) {
      await client.insert(todo).values(inserted);
    }
  }

  it.each([
    { name: "최근 순서의 첫 쪽", sort: "LATEST" },
    { name: "날짜 순서의 첫 쪽", sort: "SCHEDULED_DATE" },
    { name: "날짜 순서의 다음 쪽", sort: "SCHEDULED_DATE", isNextPage: true },
  ] as const)("$name 검색은 다른 사용자의 행을 읽지 않고 사용자 색인으로 좁힌다", async (page) => {
    // Given
    const reader = new DrizzleTodoSearchReader(
      createDatabaseTransactionFixture(client).transactionHost,
    );
    const query = {
      sort: page.sort,
      userId: UserId.reconstitute(targetUserId),
      term: TodoSearchTerm.create("회의"),
      today: TODAY,
      limit: 21,
    };
    const firstPage = await reader.search(query);
    captured.length = 0;

    // When
    const found = await reader.search({
      ...query,
      ...("isNextPage" in page && { cursor: firstPage.at(-1)?.value }),
    });
    const statement = captured.at(-1);
    if (statement == null) {
      throw new Error("검색 SQL을 잡지 못했다");
    }
    const plan = await client.$client.query<{ "QUERY PLAN": string }>(
      `EXPLAIN ${statement.query}`,
      statement.params,
    );
    const lines = plan.rows.map((row) => row["QUERY PLAN"]).join("\n");

    // Then
    expect(found).toHaveLength(21);
    expect(lines).toMatch(/"?Todo_userId_\w+_idx"?/);
    expect(lines).not.toContain('Seq Scan on "Todo"');
  });
});
