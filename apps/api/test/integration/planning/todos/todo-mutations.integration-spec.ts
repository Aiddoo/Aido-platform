import type { TodoRepeat } from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { TODO_SERIES_LIMITS } from "@aido/api/vocabulary";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { eq, sql } from "drizzle-orm";
import { omit } from "es-toolkit";

import { DAILY_COMPLETION_CACHE_SUBSCRIPTIONS } from "#api/modules/insights/daily-completions/infrastructure/event-handlers/daily-completion-cache.event-handler";
import { DeleteTodoCategoryUseCase } from "#api/modules/planning/todo-categories/application/use-cases/delete-todo-category.use-case";
import { TodoCategoryId } from "#api/modules/planning/todo-categories/domain/todo-category-id.vo";
import { TodoSeriesId } from "#api/modules/planning/todo-series/domain/todo-series-id.vo";
import { StagedTodoCreatorPort } from "#api/modules/planning/todos/application/ports/staged-todo-creator.port";
import { TodoOccurrenceWriterPort } from "#api/modules/planning/todos/application/ports/todo-occurrence-writer.port";
import { TodoRepositoryPort } from "#api/modules/planning/todos/application/ports/todo.repository.port";
import { AddTodoItemUseCase } from "#api/modules/planning/todos/application/use-cases/add-todo-item.use-case";
import { CreateTodoUseCase } from "#api/modules/planning/todos/application/use-cases/create-todo.use-case";
import { ReorderTodoItemsUseCase } from "#api/modules/planning/todos/application/use-cases/reorder-todo-items.use-case";
import { SetTodoCompletedUseCase } from "#api/modules/planning/todos/application/use-cases/set-todo-completed.use-case";
import type { TodoDetailsPatch } from "#api/modules/planning/todos/domain/todo-details-patch.domain-service";
import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import {
  todo,
  todoCategory,
  todoItem,
  todoSeries,
  user as userTable,
} from "#api/platform/database/schema/index";
import { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import { DomainEventPublisherPort } from "#api/shared/application/ports/domain-event-publisher.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { plainDateFromDate } from "#api/shared/domain/time/plain-date";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "../../../e2e/helpers/e2e-app-factory.js";

const AT = new Date("2027-01-04T12:00:00.000Z");
function statementSummary(statements: readonly string[]) {
  const business = statements.filter(
    (statement) => !/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(statement.trim()),
  );
  const locks = business.filter((statement) => statement.includes("pg_advisory_xact_lock"));
  return { total: business.length, orm: business.length - locks.length, locks: locks.length };
}

describe("Todo 변경 원자성·Drizzle 쿼리 실행 수 (실제 PostgreSQL)", () => {
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let userId: string;
  let todoId: number;
  let categoryId: number;
  let recording: string[] | null = null;

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) =>
        createTestClient(url, { max: 6 }, (statement) => {
          if (recording !== null) {
            recording.push(statement);
          }
        }),
    });
    client = await database.start();
    context = await createE2eApp({ testDatabase: database });
  });
  beforeEach(async () => {
    recording = null;
    await context.reset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AT);
    const user = createUserRowFixture({
      id: createEntityId(),
      email: "planning-mutations@example.com",
      userTag: "PLANPG01",
    });
    await client.insert(userTable).values(user);
    userId = user.id;
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
      .returning();
    if (category === undefined) {
      throw new Error("category fixture 누락");
    }
    categoryId = category.id;
    todoId = await createTodo();
  });
  afterEach(() => {
    recording = null;
    vi.useRealTimers();
  });
  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database?.stop();
    }
  });

  async function createTodo() {
    const [created] = await client
      .insert(todo)
      .values(
        omit(
          createTodoRowFixture({
            userId,
            categoryId,
            completed: false,
            startDate: plainDateFromDate(AT),
            sortOrder: 0,
          }),
          ["id"],
        ),
      )
      .returning({ id: todo.id });
    if (created === undefined) {
      throw new Error("todo fixture 누락");
    }
    return created.id;
  }

  async function readItems() {
    return client.query.todoItem.findMany({
      columns: { id: true, sortOrder: true },
      where: { todoId },
      orderBy: { sortOrder: "asc" },
    });
  }

  async function createItems(itemCount: number) {
    await client.insert(todoItem).values(
      Array.from({ length: itemCount }, (_, sortOrder) => ({
        todoId,
        title: `항목 ${sortOrder}`,
        sortOrder,
        updatedAt: nowInstant(),
      })),
    );
    return readItems();
  }

  async function holdTodoRow() {
    const acquired = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const holding = client.transaction(async (transaction) => {
      await transaction.select({ id: todo.id }).from(todo).where(eq(todo.id, todoId)).for("update");
      acquired.resolve();
      await released.promise;
    });
    await Promise.race([
      acquired.promise,
      holding.then(() => {
        throw new Error("Todo 잠금이 경쟁 요청보다 먼저 종료됨");
      }),
    ]);
    return async () => {
      released.resolve();
      await holding;
    };
  }

  async function waitForBlockedRequests(expected: number) {
    await vi.waitFor(
      async () => {
        const waiting = await client.execute<{ count: number }>(sql`
          SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname=current_database() AND wait_event_type='Lock'
        `);
        expect(waiting.rows[0]?.count).toBe(expected);
      },
      { timeout: 5000, interval: 10 },
    );
  }

  async function contend<T>(first: () => Promise<T>, second: () => Promise<T>) {
    const release = await holdTodoRow();
    const outcomes = Promise.allSettled([first(), second()]);
    try {
      await waitForBlockedRequests(2);
    } finally {
      await release();
      await outcomes;
    }
    return outcomes;
  }

  it("19개 item에 동시 추가하면 하나만 성공하고 20개·고유 sortOrder를 유지한다", async () => {
    // Given
    await createItems(19);
    const add = context.module.get(AddTodoItemUseCase);

    // When
    const outcomes = await contend(
      () => add.execute({ todoId, userId, title: "첫 요청", timezone: "UTC" }),
      () => add.execute({ todoId, userId, title: "두 번째 요청", timezone: "UTC" }),
    );
    const items = await client.query.todoItem.findMany({
      columns: { sortOrder: true },
      where: { todoId },
    });

    // Then
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((outcome) => outcome.status === "rejected")?.reason).toMatchObject({
      errorCode: ErrorCode.TODO_0821,
      details: { currentCount: 20, maxPerTodo: 20 },
    });
    expect(items).toHaveLength(20);
    expect(new Set(items.map((item) => item.sortOrder)).size).toBe(20);
  });

  it("동일한 완료 요청 두 개는 모두 응답하되 실제 완료 이벤트는 한 번 발행한다", async () => {
    // Given
    const publisher = context.module.get(DomainEventPublisherPort);
    const publish = vi.spyOn(publisher, "publish");
    const toggle = context.module.get(SetTodoCompletedUseCase);

    // When
    const outcomes = await contend(
      () =>
        toggle.execute({
          id: todoId,
          userId,
          completed: true,
          timezone: "Asia/Seoul",
        }),
      () =>
        toggle.execute({
          id: todoId,
          userId,
          completed: true,
          timezone: "Asia/Seoul",
        }),
    );

    // Then
    expect(outcomes.every((outcome) => outcome.status === "fulfilled")).toBe(true);
    expect(
      publish.mock.calls
        .flatMap(([events]) => events)
        .filter((event) => event.eventName === "planning.todo.completed"),
    ).toHaveLength(1);
    expect(
      await client.query.todo.findFirst({
        columns: { completed: true, completedAt: true },
        where: { id: todoId },
      }),
    ).toMatchObject({ completed: true });
  });

  it("한 Todo의 잠금 대기는 같은 사용자의 다른 Todo item 추가를 막지 않는다", async () => {
    // Given
    const otherTodoId = await createTodo();
    const add = context.module.get(AddTodoItemUseCase);
    const release = await holdTodoRow();
    const blocked = add.execute({ todoId, userId, title: "대기 중", timezone: "UTC" });

    // When
    try {
      await waitForBlockedRequests(1);
      const response = await add.execute({
        todoId: otherTodoId,
        userId,
        title: "독립 요청",
        timezone: "UTC",
      });

      // Then
      expect(response.items.map((item) => item.title)).toEqual(["독립 요청"]);
      await waitForBlockedRequests(1);
    } finally {
      await release();
      await blocked;
    }
  });

  it("item 재정렬에 모르는 항목이 섞이면 TODO_0822로 거절하고 순서를 바꾸지 않는다", async () => {
    // Given
    const items = await createItems(2);
    const first = items.at(0);
    if (first === undefined) {
      throw new Error("item fixture 누락");
    }

    // When
    const result = context.module
      .get(ReorderTodoItemsUseCase)
      .execute({ todoId, userId, itemIds: [first.id, 999_999] });

    // Then
    await expect(result).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0822 });
    expect(await readItems()).toEqual(items);
  });

  it("부분 수정은 명시적 null·false를 저장하고 생략한 칸은 이전 값을 유지한다", async () => {
    // Given
    const repository = context.module.get(TodoRepositoryPort);
    const unitOfWork = context.module.get(UnitOfWorkPort);
    const edit = (patch: TodoDetailsPatch) =>
      unitOfWork.run(async () => {
        const found = await repository.findByIdAndUserId(
          TodoId.reconstitute(todoId),
          UserId.reconstitute(userId),
        );
        if (found?.updateDetails(patch, "UTC", instantFromDate(AT)) === true) {
          await repository.save(found);
        }
      });
    await edit({
      title: "기존 제목",
      completed: true,
      endDate: Temporal.PlainDate.from("2027-01-05"),
    });

    // When
    await edit({ completed: false, endDate: null });

    // Then
    const row = await client.query.todo.findFirst({
      columns: { title: true, completed: true, completedAt: true, endDate: true },
      where: { id: todoId },
    });
    expect(row).toEqual({ title: "기존 제목", completed: false, completedAt: null, endDate: null });
  });

  it("3개 item 재정렬은 PK 선행 조회 없이 행 잠금·할 일 행 UPDATE·항목 upsert 한 문장, 잠금 포함 6 SQL로 끝낸다", async () => {
    // Given
    const items = await createItems(3);
    const itemIds = items.map((item) => item.id).reverse();
    const statements: string[] = [];
    recording = statements;

    // When
    const response = await context.module
      .get(ReorderTodoItemsUseCase)
      .execute({ todoId, userId, itemIds });
    recording = null;

    // Then
    expect(response.items.map((item) => item.id)).toEqual(itemIds);
    expect(statementSummary(statements)).toEqual({ total: 6, orm: 5, locks: 1 });
    expect(
      statements.filter((statement) =>
        /^select (?:(?!\sfrom\s)[^])*\sfrom "TodoItem"/i.test(statement),
      ),
    ).toHaveLength(0);
    process.stdout.write(
      `PLANNING_QUERY_AFTER_RESULT ${JSON.stringify({ scenario: "reorder-3-items", ...statementSummary(statements), fixture: { items: 3 }, transactionControlsExcluded: true })}\n`,
    );
  });

  it("하위 항목이 있는 할 일을 완료하면 하위 항목 문장 없이 할 일 행만 저장한다", async () => {
    // Given
    const items = await createItems(3);
    const statements: string[] = [];
    recording = statements;

    // When
    const response = await context.module
      .get(SetTodoCompletedUseCase)
      .execute({ id: todoId, userId, completed: true, timezone: "UTC" });
    recording = null;

    // Then
    expect(response.completed).toBe(true);
    expect(
      statements.filter(
        (statement) =>
          /"TodoItem"/.test(statement) && /^(insert|delete|update|with)/i.test(statement.trim()),
      ),
    ).toEqual([]);
    expect(await readItems()).toEqual(items);
    process.stdout.write(
      `PLANNING_QUERY_AFTER_RESULT ${JSON.stringify({ scenario: "complete-with-3-items", ...statementSummary(statements), fixture: { items: 3 }, transactionControlsExcluded: true })}\n`,
    );
  });

  it("반복 부모 3개와 item 6개는 각 한 번의 bulk INSERT와 잠금 포함 7 SQL로 저장한다", async () => {
    // Given
    await client.delete(todo).where(eq(todo.id, todoId));
    const statements: string[] = [];
    recording = statements;

    // When
    const response = await context.module.get(CreateTodoUseCase).execute({
      userId: UserId.reconstitute(userId),
      categoryId: TodoCategoryId.reconstitute(categoryId),
      title: "반복 생성",
      startDate: Temporal.PlainDate.from("2027-01-04"),
      scheduledTime: null,
      timezone: "Asia/Seoul",
      isAllDay: true,
      visibility: "PUBLIC",
      items: [{ title: "첫 항목" }, { title: "둘째 항목" }],
      repeat: { frequency: "DAILY", end: { type: "COUNT", count: 3 } },
    });
    recording = null;

    // Then
    expect(response.todos).toHaveLength(3);
    expect(response.todos.map((created) => created.items.map((item) => item.title))).toEqual(
      Array.from({ length: 3 }, () => ["첫 항목", "둘째 항목"]),
    );
    expect(response.todos.map((created) => created.sortOrder)).toEqual([1024, 2048, 3072]);
    expect(statements.filter((statement) => /^insert into "Todo"/i.test(statement))).toHaveLength(
      1,
    );
    expect(
      statements.filter((statement) => /^insert into "TodoItem"/i.test(statement)),
    ).toHaveLength(1);
  });

  it("규칙 하나로 체크리스트 포함 90일 회차를 Todo·TodoItem INSERT 한 번씩으로 만든다", async () => {
    // Given
    const statements: string[] = [];
    recording = statements;
    // When
    const response = await context.module.get(CreateTodoUseCase).execute({
      userId: UserId.reconstitute(userId),
      categoryId: TodoCategoryId.reconstitute(categoryId),
      title: "매일 반복",
      startDate: plainDateFromDate(AT),
      timezone: "UTC",
      items: [{ title: "항목" }],
      repeat: { frequency: "DAILY", end: { type: "NEVER" } },
    });
    recording = null;
    // Then
    expect(response.todos).toHaveLength(TODO_SERIES_LIMITS.VISIBLE_AHEAD_DAYS + 1);
    expect(statements.filter((statement) => /^insert into "Todo"/i.test(statement))).toHaveLength(
      1,
    );
    expect(
      statements.filter((statement) => /^insert into "TodoItem"/i.test(statement)),
    ).toHaveLength(1);
    expect(await client.$count(todoSeries, eq(todoSeries.userId, userId))).toBe(1);
  });

  describe("카테고리와 규칙", () => {
    async function createCategory(name: string) {
      const [category] = await client
        .insert(todoCategory)
        .values({
          userId,
          name,
          color: "#123456",
          updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
          sortOrder: 1,
        })
        .returning();
      if (category === undefined) {
        throw new Error("category fixture 누락");
      }
      return category.id;
    }

    function startSeries(target: number, repeat: TodoRepeat) {
      return context.module.get(CreateTodoUseCase).execute({
        userId: UserId.reconstitute(userId),
        categoryId: TodoCategoryId.reconstitute(target),
        title: "카테고리 반복",
        startDate: plainDateFromDate(AT),
        timezone: "UTC",
        repeat,
      });
    }

    it("카테고리를 지우며 옮기면 회차와 진행 중 규칙을 함께 옮긴다", async () => {
      // Given
      const source = await createCategory("지울 카테고리");
      const { series } = await startSeries(source, { frequency: "DAILY", end: { type: "NEVER" } });
      // When
      await context.module
        .get(DeleteTodoCategoryUseCase)
        .execute({ userId, categoryId: source, moveToCategoryId: categoryId });
      // Then
      const moved = await client.query.todoSeries.findFirst({ where: { id: series?.id } });
      expect(moved?.categoryId).toBe(categoryId);
      expect(await client.$count(todo, eq(todo.categoryId, source))).toBe(0);
    });

    it("진행 중 규칙이 있으면 할 일이 없어도 옮길 곳을 묻는다", async () => {
      // Given
      const source = await createCategory("규칙만 있는 카테고리");
      await startSeries(source, { frequency: "DAILY", end: { type: "NEVER" } });
      await client.delete(todo).where(eq(todo.categoryId, source));
      // When
      const outcome = context.module
        .get(DeleteTodoCategoryUseCase)
        .execute({ userId, categoryId: source });
      // Then
      await expect(outcome).rejects.toMatchObject({ errorCode: ErrorCode.TODO_CATEGORY_0855 });
    });

    it("끝난 규칙만 남은 카테고리는 묻지 않고 지운다", async () => {
      // Given
      const source = await createCategory("끝난 규칙 카테고리");
      const { series } = await startSeries(source, {
        frequency: "DAILY",
        end: { type: "COUNT", count: 1 },
      });
      await client.delete(todo).where(eq(todo.categoryId, source));
      // When
      await context.module.get(DeleteTodoCategoryUseCase).execute({ userId, categoryId: source });
      // Then
      expect(
        await client.query.todoSeries.findFirst({ where: { id: series?.id } }),
      ).toBeUndefined();
    });

    it("미래 회차는 한도에 세지 않고 진행 중 규칙 하나로 센다", async () => {
      // Given
      await startSeries(categoryId, { frequency: "DAILY", end: { type: "NEVER" } });
      // When
      const usage = await context.module
        .get(TodoRepositoryPort)
        .countCategoryUsage(UserId.reconstitute(userId), TodoCategoryId.reconstitute(categoryId));
      // Then
      expect(usage).toBe(2);
    });
  });

  describe("커밋 후 생성 포트", () => {
    // 커밋 뒤 in-process 전달은 구독 이름 채널로 가므로 그 채널에 도착한 것만 커밋된 이벤트다
    function recordCommittedOccurrencesCreated(): { readonly delivered: unknown[] } {
      const channel = DAILY_COMPLETION_CACHE_SUBSCRIPTIONS.find(
        ({ eventName }) => eventName === "planning.todo-series.occurrences-created",
      )?.name;
      if (channel == null) {
        throw new Error("회차 생성 구독이 없습니다.");
      }
      const delivered: unknown[] = [];
      const emitter = context.module.get(EventEmitter2);
      const listener = (payload: unknown) => {
        delivered.push(payload);
      };
      emitter.on(channel, listener);
      onTestFinished(() => {
        emitter.off(channel, listener);
      });
      return { delivered };
    }

    function stageInsideUnitOfWork(afterStage: () => Promise<void>) {
      const creator = context.module.get<StagedTodoCreatorPort>(StagedTodoCreatorPort);
      const unitOfWork = context.module.get(UnitOfWorkPort);
      const registry = context.module.get(AfterCommitTaskRegistryPort);
      return unitOfWork.run(async () => {
        const staged = await creator.stage({
          userId: UserId.reconstitute(userId),
          categoryId: TodoCategoryId.reconstitute(categoryId),
          title: "포트 반복",
          startDate: Temporal.PlainDate.from("2027-01-04"),
          scheduledTime: "09:00",
          timezone: "Asia/Seoul",
          repeat: { frequency: "DAILY", end: { type: "UNTIL", date: "2027-01-05" } },
        });
        registry.register(staged.afterCommit);
        await afterStage();
        return staged;
      });
    }

    it("바깥 트랜잭션이 롤백되면 할 일도 생성 이벤트도 남지 않는다", async () => {
      // Given
      const { delivered } = recordCommittedOccurrencesCreated();
      const failure = new Error("바깥 작업 실패");
      // When
      const outcome = stageInsideUnitOfWork(() => Promise.reject(failure));
      // Then
      await expect(outcome).rejects.toBe(failure);
      expect(delivered).toEqual([]);
      expect(await client.$count(todo, eq(todo.title, "포트 반복"))).toBe(0);
    });

    it("커밋에 성공하면 그 뒤에 규칙당 생성 이벤트 하나를 낸다", async () => {
      // Given
      const { delivered } = recordCommittedOccurrencesCreated();
      // When
      const staged = await stageInsideUnitOfWork(async () => {
        expect(delivered).toEqual([]);
      });
      // Then
      expect(staged.todos).toHaveLength(2);
      expect(delivered).toEqual([expect.objectContaining({ userId })]);
      expect(staged.todos.every((created) => !created.isAllDay)).toBe(true);
    });
  });

  it("반복 item 저장이 실패하면 부모 bulk 생성도 rollback한다", async () => {
    // Given
    const repository = context.module.get(TodoOccurrenceWriterPort);
    const unitOfWork = context.module.get(UnitOfWorkPort);
    const before = await client.query.todo.findMany({ columns: { id: true }, where: { userId } });

    // When
    const result = unitOfWork.run(async () =>
      repository.insertOccurrences(
        [
          {
            id: (await repository.nextIds(1))[0] ?? TodoId.reconstitute(0),
            userId,
            categoryId,
            title: "rollback 대상",
            priority: "NONE",
            reminderMinutes: null,
            startDate: plainDateFromDate(AT),
            endDate: null,
            scheduledLocalTime: null,
            scheduledTime: null,
            sortOrder: 1,
            isAllDay: true,
            visibility: "PUBLIC",
            occurrenceDate: Temporal.PlainDate.from("2027-01-04"),
            createdAt: instantFromDate(AT),
          },
        ],
        TodoSeriesId.reconstitute("00000000-0000-4000-8000-000000000701"),
        [{ title: "x".repeat(201) }],
      ),
    );

    // Then
    await expect(result).rejects.toThrow();
    expect(await client.query.todo.findMany({ columns: { id: true }, where: { userId } })).toEqual(
      before,
    );
    expect(await client.query.todoItem.findMany({ columns: { id: true } })).toEqual([]);
  });
});
