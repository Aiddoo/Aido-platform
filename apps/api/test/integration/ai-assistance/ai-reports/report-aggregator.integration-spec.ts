import { ClsPluginTransactional, TransactionHost } from "@nestjs-cls/transactional";
import { TransactionalAdapterDrizzleOrm } from "@nestjs-cls/transactional-adapter-drizzle-orm";
import { Module, type DynamicModule } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { ClsModule } from "nestjs-cls";
import { vi } from "vitest";

import { TodoStatsReaderPort } from "#api/modules/ai-assistance/ai-reports/application/ports/todo-stats.reader.port";
import type {
  ReportAggregation,
  AggregateParams,
} from "#api/modules/ai-assistance/ai-reports/domain/ai-reports.constants";
import { assembleAggregatedData } from "#api/modules/ai-assistance/ai-reports/domain/report-aggregation.domain-service";
import { resolveLastReportWindow } from "#api/modules/ai-assistance/ai-reports/domain/report-period.domain-service";
import { DrizzleTodoStatsReader } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-todo-stats.reader";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { DatabaseCacheKey } from "#api/platform/cache/keyspace/database.keyspace";
import { ClsUnitOfWork } from "#api/platform/database/cls-unit-of-work";
import { DRIZZLE, type DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { PostgresTimezoneReader } from "#api/platform/database/postgres-timezone.reader";
import { todo, todoCategory, user } from "#api/platform/database/schema/index";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { plainDateFromDate } from "#api/shared/domain/time/plain-date";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import { createTestClient } from "#test/setup/database-context";
import { suppressLogger } from "#test/setup/suppress-logger";
import type { TestDatabaseClient } from "#test/setup/test-database";
import { createUserDatabaseFixture } from "#test/setup/user-database-fixture";

import { TestDatabase } from "../../../setup/test-database.js";

@Module({})
class ReportDatabaseTestModule {
  static register(client: TestDatabaseClient): DynamicModule {
    return {
      module: ReportDatabaseTestModule,
      providers: [{ provide: DRIZZLE, useValue: client }],
      exports: [DRIZZLE],
    };
  }
}

describe("ReportAggregator 통합 테스트 (실제 DB)", () => {
  let module: TestingModule;
  let reader: TodoStatsReaderPort;
  let testDb: TestDatabase;
  let client: TestDatabaseClient;
  let transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  let uow: ClsUnitOfWork;

  const aggregate = async (params: AggregateParams): Promise<ReportAggregation> => {
    const inputs = await reader.fetchAggregationInputs(params);
    const result = assembleAggregatedData(inputs, params, "기타");
    const transactionInputs = await uow.run(() => reader.fetchAggregationInputs(params));
    expect(assembleAggregatedData(transactionInputs, params, "기타")).toEqual(result);
    // 첫 리포트를 만들 수 있다고 알리는 값과 실제로 만들 때 세는 값이 갈라지지 않게 모든 경우에 견준다
    expect(await reader.hasActivity(params)).toBe(result.hasActivity);
    return result;
  };

  let testUserId: string;

  beforeAll(async () => {
    testDb = new TestDatabase({ createClient: (connectionUri) => createTestClient(connectionUri) });
    client = await testDb.start();

    const databaseModule = ReportDatabaseTestModule.register(client);
    module = await Test.createTestingModule({
      imports: [
        databaseModule,
        ClsModule.forRoot({
          global: true,
          plugins: [
            new ClsPluginTransactional({
              imports: [databaseModule],
              adapter: new TransactionalAdapterDrizzleOrm({ drizzleInstanceToken: DRIZZLE }),
            }),
          ],
        }),
      ],
      providers: [
        PostgresTimezoneReader,
        {
          provide: CacheStorePort,
          useValue: new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
        },
        { provide: TodoStatsReaderPort, useClass: DrizzleTodoStatsReader },
        ClsUnitOfWork,
      ],
    }).compile();
    suppressLogger();

    await module.init();
    reader = module.get(TodoStatsReaderPort);
    transactionHost = module.get(TransactionHost);
    uow = module.get(ClsUnitOfWork);
  }, 60_000); // 컨테이너 시작에 시간이 걸릴 수 있음

  beforeEach(async () => {
    vi.clearAllMocks();
    await testDb.cleanup();

    const userTag = Date.now().toString(36).toUpperCase().slice(-8);
    const created = await createUserDatabaseFixture(
      client,
      { email: "test-aggregator@example.com", status: "ACTIVE", userTag },
      { profile: { id: createEntityId(), name: "테스트 유저" } },
    );
    testUserId = created.id;

    await client.insert(todoCategory).values([
      {
        userId: testUserId,
        name: "업무",
        color: "#FF0000",
        icon: "paw",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        sortOrder: 0,
      },
      {
        userId: testUserId,
        name: "개인",
        color: "#00FF00",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        sortOrder: 1,
      },
    ]);
  });

  afterAll(async () => {
    try {
      if (module) {
        expect(await client.$count(user)).toBeGreaterThan(0);
        await module.close();
      }
    } finally {
      if (testDb) {
        await testDb.stop();
      }
    }
  });

  async function createTodo(data: {
    startDate: Date;
    completed?: boolean;
    completedAt?: Date;
    categoryName?: string;
  }): Promise<void> {
    const category = await client.query.todoCategory.findFirst({
      where: { userId: testUserId, name: data.categoryName ?? "업무" },
    });

    if (category === undefined) {
      throw new Error(`Category ${data.categoryName ?? "업무"} not found`);
    }

    await client.insert(todo).values({
      userId: testUserId,
      categoryId: category.id,
      title: "테스트 할 일",
      startDate: plainDateFromDate(data.startDate),
      completed: data.completed ?? false,
      completedAt: data.completedAt == null ? null : instantFromDate(data.completedAt),
      isAllDay: true,
      visibility: "PUBLIC",
      sortOrder: 0,
      updatedAt: nowInstant(),
    });
  }

  function createParams(overrides?: Partial<AggregateParams>): AggregateParams {
    return {
      userId: testUserId,
      startDate: new Date("2026-02-23T00:00:00.000Z"),
      endDate: new Date("2026-03-02T00:00:00.000Z"),
      prevStartDate: new Date("2026-02-16T00:00:00.000Z"),
      prevEndDate: new Date("2026-02-23T00:00:00.000Z"),
      timezone: "UTC",
      ...overrides,
    };
  }

  describe("빈 데이터", () => {
    it("할 일이 없으면 hasActivity: false, 모든 통계 0을 반환해야 한다", async () => {
      // Given
      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.hasActivity).toBe(false);
      expect(result.totalTodos).toBe(0);
      expect(result.completedTodos).toBe(0);
      expect(result.completionRate).toBe(0);
      expect(result.prevCompletionRate).toBeNull();
      expect(result.streakDays).toBe(0);
      expect(result.categoryBreakdown).toEqual([]);
      expect(result.timePatterns).toEqual([]);
    });

    it("빈 데이터에서도 dayPatterns은 7개 요일을 반환해야 한다", async () => {
      // Given
      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.dayPatterns).toHaveLength(7);
      const days = result.dayPatterns.map((p) => p.day);
      expect(days).toContain("MON");
      expect(days).toContain("SUN");
    });
  });

  describe("정상 데이터 집계", () => {
    it("전체/완료 할 일 수와 달성률을 정확하게 계산해야 한다", async () => {
      // Given
      await createTodo({
        startDate: new Date("2026-02-24T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-24T05:00:00.000Z"),
      });
      await createTodo({
        startDate: new Date("2026-02-25T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-25T10:00:00.000Z"),
      });
      await createTodo({
        startDate: new Date("2026-02-26T00:00:00.000Z"),
        completed: false,
      });

      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.totalTodos).toBe(3);
      expect(result.completedTodos).toBe(2);
      expect(result.completionRate).toBe(67);
      expect(result.hasActivity).toBe(true);
    });

    it("카테고리별 집계가 정확해야 한다", async () => {
      // Given
      await createTodo({
        startDate: new Date("2026-02-24T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-24T05:00:00.000Z"),
        categoryName: "업무",
      });
      await createTodo({
        startDate: new Date("2026-02-25T00:00:00.000Z"),
        completed: false,
        categoryName: "업무",
      });
      await createTodo({
        startDate: new Date("2026-02-26T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-26T10:00:00.000Z"),
        categoryName: "개인",
      });

      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.categoryBreakdown).toHaveLength(2);

      const work = result.categoryBreakdown.find((c) => c.name === "업무");
      expect(work).toBeDefined();
      expect(work?.total).toBe(2);
      expect(work?.completed).toBe(1);
      expect(work?.rate).toBe(50);
      expect(work?.icon).toBe("paw");

      const personal = result.categoryBreakdown.find((c) => c.name === "개인");
      expect(personal).toBeDefined();
      expect(personal?.total).toBe(1);
      expect(personal?.completed).toBe(1);
      expect(personal?.rate).toBe(100);
      expect(personal?.icon).toBeNull();
    });

    it("시간대별 패턴이 completedAt 기반으로 계산되어야 한다", async () => {
      // Given
      await createTodo({
        startDate: new Date("2026-02-24T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-24T10:30:00.000Z"),
      });
      await createTodo({
        startDate: new Date("2026-02-25T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-25T10:45:00.000Z"),
      });

      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.timePatterns.length).toBeGreaterThan(0);
      const hourTen = result.timePatterns.find((p) => p.hour === 10);
      expect(hourTen).toBeDefined();
      expect(hourTen?.count).toBe(2);
    });

    it.each([
      {
        timezone: "America/Los_Angeles",
        nextMonday: "2026-03-09",
        before: "2026-03-08T09:59:59.999Z",
        after: "2026-03-08T10:00:00.001Z",
        timePatterns: [
          { hour: 3, count: 2 },
          { hour: 1, count: 1 },
        ],
      },
      {
        timezone: "US/Pacific",
        nextMonday: "2026-11-02",
        before: "2026-11-01T08:59:59.999Z",
        after: "2026-11-01T09:00:00.001Z",
        timePatterns: [{ hour: 1, count: 3 }],
      },
      {
        timezone: "CET",
        nextMonday: "2026-07-13",
        before: "2026-07-12T08:59:59.999Z",
        after: "2026-07-12T09:00:00.001Z",
        timePatterns: [
          { hour: 11, count: 2 },
          { hour: 10, count: 1 },
        ],
      },
    ])(
      "[$timezone] 서머타임을 반영하고 같은 순간에 끝낸 할 일도 각각 센다",
      async ({ timezone, nextMonday, before, after, timePatterns }) => {
        // Given
        const window = resolveLastReportWindow({
          type: "WEEKLY",
          localToday: Temporal.PlainDate.from(nextMonday),
          timezone,
        });
        const params = createParams({ ...window, timezone });
        const first = {
          startDate: new Date(`${window.periodStart}T00:00:00.000Z`),
          completedAt: new Date(before),
        };
        const last = {
          startDate: new Date(`${window.periodEnd}T00:00:00.000Z`),
          completedAt: new Date(after),
        };
        await createTodo({ ...first, completed: true });
        await createTodo({ ...last, completed: true });
        await createTodo({ ...last, completed: true });
        await createTodo({ startDate: last.startDate, completed: true });
        await createTodo({ ...first, completed: false });

        // When
        const result = await aggregate(params);

        // Then
        expect(result.dailyCompletions[0]).toMatchObject({ total: 2, completed: 1 });
        expect(result.dailyCompletions.at(-1)).toMatchObject({ total: 3, completed: 3 });
        expect(result).toMatchObject({ totalTodos: 5, completedTodos: 4, timePatterns });
      },
    );

    it("DB에서 아직 지원하지 않는 시간대도 완료 순간의 현지 시각으로 집계한다", async () => {
      // Given
      const cache = module.get(CacheStorePort);
      const key = DatabaseCacheKey.timezoneNames();
      await cache.set(key, ["UTC"], 60_000);
      const params = createParams({ timezone: "Asia/Kathmandu" });
      const completed = {
        startDate: params.startDate,
        completed: true,
        completedAt: new Date("2026-02-23T17:15:00.000Z"),
      };
      try {
        await createTodo(completed);
        await createTodo(completed);
        await createTodo({ startDate: params.startDate, completed: true });

        // When
        const result = await aggregate(params);

        // Then
        expect(result.timePatterns).toEqual([{ hour: 23, count: 2 }]);
        expect(result.completedTodos).toBe(3);
      } finally {
        await cache.del(key);
      }
    });

    it("이전 기간 달성률을 정확하게 계산해야 한다", async () => {
      // Given
      await createTodo({
        startDate: new Date("2026-02-17T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-17T10:00:00.000Z"),
      });
      await createTodo({
        startDate: new Date("2026-02-18T00:00:00.000Z"),
        completed: false,
      });

      await createTodo({
        startDate: new Date("2026-02-24T00:00:00.000Z"),
        completed: true,
        completedAt: new Date("2026-02-24T10:00:00.000Z"),
      });

      const params = createParams();

      // When
      const result = await aggregate(params);

      // Then
      expect(result.prevCompletionRate).toBe(50);
      expect(result.completionRate).toBe(100);
    });
  });
  it("활성 UoW의 미커밋 쓰기를 읽고 롤백 후 조회에 노출하지 않는다", async () => {
    // Given
    const params = createParams();
    const category = await client.query.todoCategory.findFirst({ where: { userId: testUserId } });
    if (category === undefined) {
      throw new Error("category fixture 누락");
    }

    // When
    const result = uow.run(async () => {
      await transactionHost.tx.insert(todo).values({
        userId: testUserId,
        categoryId: category.id,
        title: "미커밋 할 일",
        startDate: plainDateFromDate(params.startDate),
        completed: true,
        completedAt: Temporal.Instant.from("2026-02-23T23:30:00.000Z"),
        updatedAt: nowInstant(),
      });
      const inputs = await reader.fetchAggregationInputs(params);
      expect(assembleAggregatedData(inputs, params, "기타").totalTodos).toBe(1);
      throw new Error("rollback");
    });

    // Then
    await expect(result).rejects.toThrow("rollback");
    expect((await aggregate(params)).totalTodos).toBe(0);
  });

  it("UTC DATE 경계와 null 완료 시각을 유지하고 다른 사용자의 데이터를 제외한다", async () => {
    // Given
    const params = createParams({ timezone: "Asia/Seoul" });
    await createTodo({ startDate: params.startDate, completed: true });
    await createTodo({
      startDate: new Date("2026-03-01T00:00:00.000Z"),
      completed: true,
      completedAt: new Date("2026-03-01T23:30:00.000Z"),
    });
    await createTodo({ startDate: params.endDate, completed: true, completedAt: params.endDate });
    const [otherUser] = await client
      .insert(user)
      .values({
        email: "other-aggregator@example.com",
        userTag: "OTHER001",
        status: "ACTIVE",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
      })
      .returning();
    if (otherUser === undefined) {
      throw new Error("other user fixture 누락");
    }
    const [otherCategory] = await client
      .insert(todoCategory)
      .values({
        userId: otherUser.id,
        name: "다른 사용자",
        color: "#FF0000",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        sortOrder: 0,
      })
      .returning();
    if (otherCategory === undefined) {
      throw new Error("other category fixture 누락");
    }
    await client.insert(todo).values({
      userId: otherUser.id,
      categoryId: otherCategory.id,
      title: "다른 사용자의 할 일",
      startDate: plainDateFromDate(params.startDate),
      completed: true,
      completedAt: instantFromDate(params.startDate),
      updatedAt: nowInstant(),
    });

    // When
    const result = await aggregate(params);

    // Then
    expect(result.totalTodos).toBe(2);
    expect(result.completedTodos).toBe(2);
    expect(result.timePatterns).toEqual([{ hour: 8, count: 1 }]);
  });
});
