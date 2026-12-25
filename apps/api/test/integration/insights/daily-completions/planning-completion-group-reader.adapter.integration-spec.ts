import { eq } from "drizzle-orm";
import { uniqBy } from "es-toolkit";

import { PlanningCompletionGroupReaderAdapter } from "#api/modules/insights/daily-completions/infrastructure/adapters/planning-completion-group-reader.adapter";
import { DrizzleTodoCompletionGroupReader } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-completion-group.reader";
import { todo, todoCategory, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { describeCompletionGroupReaderContract } from "#test/contracts/insights/completion-group-reader.contract";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createDateRangeFixture,
  createTodoSeedFixture,
  DAILY_COMPLETION_FIXTURE_FRIEND_ID,
  DAILY_COMPLETION_FIXTURE_USER_ID,
  type TodoSeed,
} from "#test/fixtures/insights/daily-completion.fixture";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("planning 조회 포트로 센 일간 완료 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  const statements: string[] = [];

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (connectionUri) =>
        createTestClient(connectionUri, {}, (statement) => {
          statements.push(statement);
        }),
    });
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: DAILY_COMPLETION_FIXTURE_USER_ID }),
        createUserRowFixture({ id: DAILY_COMPLETION_FIXTURE_FRIEND_ID }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  async function seed(todos: readonly TodoSeed[]): Promise<void> {
    const categories = uniqBy(todos, (seedTodo) => seedTodo.categoryId);
    if (categories.length > 0) {
      await client.insert(todoCategory).values(
        categories.map(({ categoryId, categoryColor, userId }) => ({
          id: categoryId,
          userId,
          name: `카테고리 ${categoryId}`,
          color: categoryColor,
          sortOrder: categoryId,
          updatedAt: nowInstant(),
        })),
      );
    }
    for (const seedTodo of todos) {
      await client.insert(todo).values({
        userId: seedTodo.userId,
        categoryId: seedTodo.categoryId,
        title: "일일 완료 집계 fixture",
        startDate: seedTodo.startDate,
        endDate: seedTodo.endDate,
        completed: seedTodo.completed,
        visibility: seedTodo.isPublic ? "PUBLIC" : "PRIVATE",
        updatedAt: nowInstant(),
      });
    }
  }

  function createReader(): PlanningCompletionGroupReaderAdapter {
    const { transactionHost } = createDatabaseTransactionFixture(client);
    return new PlanningCompletionGroupReaderAdapter(
      new DrizzleTodoCompletionGroupReader(transactionHost),
    );
  }

  describeCompletionGroupReaderContract(async (todos) => {
    await seed(todos);
    return createReader();
  });

  it("카테고리가 여럿이어도 SQL 한 문장으로 읽는다", async () => {
    // Given
    await seed([1, 2, 3].map((categoryId) => createTodoSeedFixture({ categoryId })));
    const reader = createReader();
    statements.length = 0;

    // When
    const groups = await reader.listByDateRange({
      userId: UserId.reconstitute(DAILY_COMPLETION_FIXTURE_USER_ID),
      range: createDateRangeFixture(),
    });

    // Then
    expect(groups).toHaveLength(3);
    expect(statements).toHaveLength(1);
  });

  it("카테고리가 없는 할 일은 저장되지 않아 카테고리별 수에서 빠지는 할 일이 없다", async () => {
    // Given
    await seed([createTodoSeedFixture({ categoryId: 1 })]);

    // When
    const removeCategoryInUse = client.delete(todoCategory).where(eq(todoCategory.id, 1));
    const pointToMissingCategory = client.update(todo).set({ categoryId: 404 });

    // Then
    await expect(removeCategoryInUse).rejects.toMatchObject({
      cause: { constraint: "Todo_categoryId_fkey" },
    });
    await expect(pointToMissingCategory).rejects.toMatchObject({
      cause: { constraint: "Todo_categoryId_fkey" },
    });
  });
});
