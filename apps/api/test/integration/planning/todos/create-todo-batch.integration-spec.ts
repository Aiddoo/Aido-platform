import { randomUUID } from "node:crypto";

import { ErrorCode } from "@aido/api/errors";
import { TODO_LIMITS } from "@aido/api/vocabulary";
import { omit } from "es-toolkit";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/domain/todo-category-id.vo";
import { CreateTodoBatchUseCase } from "#api/modules/planning/todos/application/use-cases/create-todo-batch.use-case";
import type { TodoBatchLine } from "#api/modules/planning/todos/application/use-cases/stage-todo-lines.use-case";
import {
  todo,
  todoBatchReceipt,
  todoCategory,
  todoItem,
  todoSeries,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { todayIn } from "#test/fixtures/platform/clock.fixture";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "../../../e2e/helpers/e2e-app-factory.js";

const TIMEZONE = "Asia/Seoul";
const MISSING_CATEGORY_ID = 2_000_000;

describe("할 일 한 번에 만들기 (실제 PostgreSQL)", () => {
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let userId: string;
  let categoryId: number;

  beforeAll(async () => {
    const database = new TestDatabase();
    client = await database.start();
    context = await createE2eApp({ testDatabase: database });
  }, 60_000);

  beforeEach(async () => {
    await context.reset();
    const owner = createUserRowFixture({
      id: createEntityId(),
      email: "todo-batch@example.com",
      userTag: "BATCHPG1",
    });
    await client.insert(userTable).values(owner);
    userId = owner.id;
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId }), ["id"]))
      .returning({ id: todoCategory.id });
    if (category == null) {
      throw new Error("카테고리 fixture 누락");
    }
    categoryId = category.id;
  });

  afterAll(async () => {
    await destroyE2eApp(context);
  });

  function line(title: string, overrides: Partial<TodoBatchLine> = {}): TodoBatchLine {
    return {
      title,
      categoryId: TodoCategoryId.reconstitute(categoryId),
      startDate: todayIn(TIMEZONE),
      ...overrides,
    };
  }

  function create(lines: readonly TodoBatchLine[], requestId: string = randomUUID()) {
    return context.module.get(CreateTodoBatchUseCase).execute({
      userId: UserId.reconstitute(userId),
      requestId,
      timezone: TIMEZONE,
      lines,
    });
  }

  async function seedOpenTodos(count: number): Promise<void> {
    await client
      .insert(todo)
      .values(
        Array.from({ length: count }, (_, index) =>
          omit(createTodoRowFixture({ userId, categoryId, sortOrder: index }), ["id"]),
        ),
      );
  }

  async function countRows() {
    return {
      todos: await client.$count(todo),
      items: await client.$count(todoItem),
      series: await client.$count(todoSeries),
      receipts: await client.$count(todoBatchReceipt),
    };
  }

  const THREE_DAYS = { frequency: "DAILY", end: { type: "COUNT", count: 3 } } as const;

  it("단일·체크리스트·반복 줄을 요청 순서대로 저장하고 접수를 남긴다", async () => {
    // Given
    const lines = [
      line("장보기", { priority: "HIGH", items: [{ title: "우유" }, { title: "빵" }] }),
      line("물 마시기", { repeat: THREE_DAYS }),
      line("회의", { scheduledTime: "09:30", reminderMinutes: [10], items: [{ title: "자료" }] }),
    ];

    // When
    const todos = await create(lines);

    // Then
    expect(
      todos.map((created) => [created.title, created.items.map((item) => item.title)]),
    ).toEqual([
      ["장보기", ["우유", "빵"]],
      ["물 마시기", []],
      ["회의", ["자료"]],
    ]);
    expect(todos[0]?.priority).toBe("HIGH");
    expect(todos[1]?.occurrenceDate).toBe(todayIn(TIMEZONE).toString());
    expect(todos[2]).toMatchObject({ scheduledLocalTime: "09:30", reminderMinutes: [10] });
    expect(await countRows()).toEqual({ todos: 5, items: 3, series: 1, receipts: 1 });
  });

  it("같은 requestId가 동시에 와도 한 번만 만들고 모두 같은 할 일을 받는다", async () => {
    // Given
    const requestId = randomUUID();
    const lines = [line("하나"), line("반복", { repeat: THREE_DAYS }), line("둘")];

    // When
    const results = await Promise.all(Array.from({ length: 4 }, () => create(lines, requestId)));

    // Then
    const [firstIds, ...otherIds] = results.map((todos) => todos.map((created) => created.id));
    expect(firstIds).toHaveLength(3);
    for (const ids of otherIds) {
      expect(ids).toEqual(firstIds);
    }
    expect(await countRows()).toEqual({ todos: 5, items: 0, series: 1, receipts: 1 });
  });

  it("중간 줄이 막히면 앞 줄의 할 일·체크리스트·반복까지 하나도 남지 않는다", async () => {
    // Given
    const requestId = randomUUID();
    const blocked = line("막힘", { categoryId: TodoCategoryId.reconstitute(MISSING_CATEGORY_ID) });
    const before = [
      line("앞", { items: [{ title: "하위" }] }),
      line("반복", { repeat: THREE_DAYS }),
    ];

    // When
    const rejected = create([...before, blocked, line("뒤")], requestId);

    // Then
    await expect(rejected).rejects.toMatchObject({
      errorCode: ErrorCode.TODO_0848,
      details: { index: 2, code: ErrorCode.TODO_CATEGORY_0851 },
    });
    expect(await countRows()).toEqual({ todos: 0, items: 0, series: 0, receipts: 0 });

    // 거절된 묶음은 접수가 남지 않아 고친 본문을 같은 requestId로 다시 보낼 수 있다
    expect(await create([...before, line("뒤")], requestId)).toHaveLength(3);
  });

  it("카테고리 한도를 넘는 줄이 있으면 자리가 남아도 하나도 만들지 않는다", async () => {
    // Given
    const existing = TODO_LIMITS.MAX_PER_CATEGORY - 1;
    await seedOpenTodos(existing);

    // When
    const rejected = create([line("들어감"), line("넘침")]);

    // Then
    await expect(rejected).rejects.toMatchObject({
      errorCode: ErrorCode.TODO_0848,
      details: { index: 1, code: ErrorCode.TODO_0811 },
    });
    expect(await countRows()).toEqual({ todos: existing, items: 0, series: 0, receipts: 0 });
  });
});
