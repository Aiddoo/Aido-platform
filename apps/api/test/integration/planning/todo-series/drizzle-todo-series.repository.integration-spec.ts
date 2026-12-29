import { TODO_ITEM_LIMITS } from "@aido/api/vocabulary";
import { eq, sql } from "drizzle-orm";
import { omit } from "es-toolkit";
import { ZodError } from "zod";

import { DrizzleTodoSeriesRepository } from "#api/modules/planning/todo-series/infrastructure/persistence/drizzle-todo-series.repository";
import { requireRecord } from "#api/platform/database/database-error.util";
import { todoCategory, todoSeries, user } from "#api/platform/database/schema/index";
import { describeTodoSeriesRepositoryContract } from "#test/contracts/planning/todo-series-repository.contract";
import { DateClock } from "#test/doubles/platform/date-clock";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTodoCategoryRowFixture } from "#test/fixtures/planning/todo-row.fixture";
import { createTodoSeriesFixture } from "#test/fixtures/planning/todo-series.fixture";
import {
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleTodoSeriesRepository (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let categoryId: number;

  beforeAll(async () => {
    database = new TestDatabase();
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    await client
      .insert(user)
      .values([
        createUserRowFixture({ id: TODO_FIXTURE_USER_ID, userTag: "PLANTS01" }),
        createUserRowFixture({ id: TODO_FIXTURE_OTHER_USER_ID, userTag: "PLANTS02" }),
      ]);
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId: TODO_FIXTURE_USER_ID }), ["id"]))
      .returning({ id: todoCategory.id });
    if (category == null) {
      throw new Error("카테고리 픽스처를 만들지 못했다");
    }
    categoryId = category.id;
  });

  afterAll(async () => {
    await database.stop();
  });

  function createRepository() {
    return new DrizzleTodoSeriesRepository(
      createDatabaseTransactionFixture(client).transactionHost,
      new DateClock(),
    );
  }

  it("예전 체크리스트의 빈 제목과 한도 밖 항목을 복원하고 다시 저장해도 그대로 둔다", async () => {
    // Given
    const repository = createRepository();
    const series = createTodoSeriesFixture({ categoryId });
    await repository.insert(series);
    const checklistTemplate = [
      { title: "", extra: "기존 값" },
      ...Array.from({ length: TODO_ITEM_LIMITS.MAX_PER_TODO }, (_, index) => ({
        title: `항목 ${index}`,
      })),
    ];
    await client
      .update(todoSeries)
      .set({ checklistTemplate })
      .where(eq(todoSeries.id, series.id.value));

    // When
    const restored = requireRecord(await repository.findByIdAndUserId(series.id, series.userId));
    await repository.save(restored);

    // Then
    const saved = await client.query.todoSeries.findFirst({ where: { id: series.id.value } });
    expect(saved?.checklistTemplate).toEqual(checklistTemplate);
  });

  it("제목 칸이 손상된 체크리스트는 빈 목록으로 복원하지 않는다", async () => {
    // Given
    const repository = createRepository();
    const series = createTodoSeriesFixture({ categoryId });
    await repository.insert(series);
    const corrupted = [{ title: "정상" }, { title: 42 }];
    await client
      .update(todoSeries)
      .set({ checklistTemplate: sql`${JSON.stringify(corrupted)}::jsonb` })
      .where(eq(todoSeries.id, series.id.value));

    // When
    const result = repository.findByIdAndUserId(series.id, series.userId);

    // Then
    await expect(result).rejects.toThrow(ZodError);
    const stored = await client.query.todoSeries.findFirst({ where: { id: series.id.value } });
    expect(stored?.checklistTemplate).toEqual(corrupted);
  });

  describeTodoSeriesRepositoryContract(async () => ({
    seriesRepository: createRepository(),
    categoryId,
  }));
});
