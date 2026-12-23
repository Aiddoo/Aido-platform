import { sql } from "drizzle-orm";
import { omit } from "es-toolkit";

import { DrizzleTodoCategoryRepository } from "#api/modules/planning/todo-categories/infrastructure/persistence/drizzle-todo-category.repository";
import { todo, todoCategory, user } from "#api/platform/database/schema/index";
import { describeTodoCategoryRepositoryContract } from "#test/contracts/planning/todo-category-repository.contract";
import { DateClock } from "#test/doubles/platform/date-clock";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import {
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const SEEDED_TODO_COUNT = 2000;

describe("DrizzleTodoCategoryRepository (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: TODO_FIXTURE_USER_ID, userTag: "PLANTC01" }),
        createUserRowFixture({ id: TODO_FIXTURE_OTHER_USER_ID, userTag: "PLANTC02" }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  describeTodoCategoryRepositoryContract(async () => ({
    categoryRepository: new DrizzleTodoCategoryRepository(
      createDatabaseTransactionFixture(client).transactionHost,
      new DateClock(),
    ),
    async seedTodo(categoryId, options) {
      await client.insert(todo).values(
        omit(
          createTodoRowFixture({
            userId: TODO_FIXTURE_USER_ID,
            categoryId,
            completed: options?.completed ?? false,
          }),
          ["id"],
        ),
      );
    },
  }));

  it("카테고리를 지울 때 도는 FK 검사는 할 일 전체가 아니라 categoryId 색인을 읽는다", async () => {
    // Given
    const [used, empty] = await client
      .insert(todoCategory)
      .values(
        [0, 1].map((sortOrder) =>
          omit(createTodoCategoryRowFixture({ userId: TODO_FIXTURE_USER_ID, sortOrder }), ["id"]),
        ),
      )
      .returning({ id: todoCategory.id });
    await client
      .insert(todo)
      .values(
        Array.from({ length: SEEDED_TODO_COUNT }, () =>
          omit(createTodoRowFixture({ userId: TODO_FIXTURE_USER_ID, categoryId: used?.id ?? 0 }), [
            "id",
          ]),
        ),
      );
    await client.execute(sql`ANALYZE "Todo"`);

    // When
    const plan = await client.execute<{ "QUERY PLAN": string }>(
      sql`EXPLAIN SELECT 1 FROM ONLY "Todo" x WHERE "categoryId" = ${empty?.id ?? 0} FOR KEY SHARE OF x`,
    );

    // Then
    expect(JSON.stringify(plan.rows)).toContain("Todo_categoryId_idx");
  });
});
