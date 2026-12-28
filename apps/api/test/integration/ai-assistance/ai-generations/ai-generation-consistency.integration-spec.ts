import { ErrorCode } from "@aido/api/errors";
import { Logger } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";

import { GetResolvedAccessUseCase } from "#api/modules/access/feature-grants/application/use-cases/get-resolved-access.use-case";
import { EntitlementCacheAdapter } from "#api/modules/access/feature-grants/infrastructure/adapters/entitlement-cache.adapter";
import { EntitlementReaderAdapter } from "#api/modules/access/feature-grants/infrastructure/adapters/entitlement-reader.adapter";
import { DrizzleAccessStateReader } from "#api/modules/access/feature-grants/infrastructure/persistence/drizzle-access-state.reader";
import type {
  AiGenerationRequest,
  AiTaskId,
  AiTaskOutputs,
} from "#api/modules/ai-assistance/ai-generations/application/ports/ai-generator.port";
import { CheckScheduledAiConsentUseCase } from "#api/modules/ai-assistance/ai-generations/application/use-cases/check-scheduled-ai-consent.use-case";
import type { AiGeneration } from "#api/modules/ai-assistance/ai-generations/domain/ai-generation.aggregate";
import { DraftReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/draft-report.use-case";
import { GenerateReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/generate-report.use-case";
import { AiReportJobName } from "#api/modules/ai-assistance/ai-reports/infrastructure/jobs/ai-report.queue";
import { ReportGenerationProcessor } from "#api/modules/ai-assistance/ai-reports/infrastructure/jobs/report-generation.processor";
import { DrizzleAiReportRepository } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-ai-report.repository";
import { DrizzleTodoStatsReader } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-todo-stats.reader";
import { AnalyzeAndCreateSuggestionsUseCase } from "#api/modules/ai-assistance/suggestions/application/use-cases/analyze-and-create-suggestions.use-case";
import { GetSuggestionContextUseCase } from "#api/modules/ai-assistance/suggestions/application/use-cases/get-suggestion-context.use-case";
import { HandleSuggestionActionUseCase } from "#api/modules/ai-assistance/suggestions/application/use-cases/handle-suggestion-action.use-case";
import { SuggestionAnalysisRun } from "#api/modules/ai-assistance/suggestions/domain/suggestion-analysis-run.entity";
import { suggestionAnalysisPeriod } from "#api/modules/ai-assistance/suggestions/domain/suggestion-dispatch-window.domain-service";
import { SuggestionId } from "#api/modules/ai-assistance/suggestions/domain/suggestion-id.vo";
import {
  Suggestion,
  type SuggestionPrimitives,
} from "#api/modules/ai-assistance/suggestions/domain/suggestion.aggregate";
import { AiSuggestionJobName } from "#api/modules/ai-assistance/suggestions/infrastructure/jobs/ai-suggestion.queue";
import { SuggestionAnalysisProcessor } from "#api/modules/ai-assistance/suggestions/infrastructure/jobs/suggestion-analysis.processor";
import { DrizzleSuggestionActivityReader } from "#api/modules/ai-assistance/suggestions/infrastructure/persistence/drizzle-suggestion-activity.reader";
import { DrizzleSuggestionAnalysisRunRepository } from "#api/modules/ai-assistance/suggestions/infrastructure/persistence/drizzle-suggestion-analysis-run.repository";
import { DrizzleSuggestionRepository } from "#api/modules/ai-assistance/suggestions/infrastructure/persistence/drizzle-suggestion.repository";
import { GetAiDataSharingConsentUseCase } from "#api/modules/identity/user-preferences/application/use-cases/get-ai-data-sharing-consent.use-case";
import { AiDataSharingConsentReaderAdapter } from "#api/modules/identity/user-preferences/infrastructure/adapters/ai-data-sharing-consent-reader.adapter";
import { DrizzleUserConsentRepository } from "#api/modules/identity/user-preferences/infrastructure/persistence/drizzle-user-consent.repository";
import { DrizzleUserRepository } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user.repository";
import { DrizzleClientAppVersionReader } from "#api/modules/notification/push-devices/infrastructure/persistence/drizzle-client-app-version.reader";
import { DrizzleRepeatingTodoTitleReader } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-repeating-todo-title.reader";
import type { StagedTodoCreatorPort } from "#api/modules/planning/todos/planning-todos.public";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { databaseSqlState, requireRecord } from "#api/platform/database/database-error.util";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import { PostgresTimezoneReader } from "#api/platform/database/postgres-timezone.reader";
import {
  aiReport,
  suggestion as suggestionTable,
  todo,
  todoCategory,
  user as userTable,
} from "#api/platform/database/schema/index";
import type { AfterCommitTask } from "#api/shared/application/ports/after-commit-task.registry.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import { StubUserLocalePreferenceReader } from "#test/doubles/ai-assistance/stub-ai-parsing-readers";
import { DateClock } from "#test/doubles/platform/date-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { createSuggestionPick } from "#test/fixtures/ai-assistance/ai-assistance-scenario.fixture";
import { createReportAiResponse } from "#test/fixtures/ai-assistance/ai-response.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTodoReadModelFixture } from "#test/fixtures/planning/todo-read-model.fixture";
import { createTodoRowFixture } from "#test/fixtures/planning/todo-row.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { suppressLogger } from "#test/setup/suppress-logger";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";
import type { User } from "#test/types/database-rows";

const translator = await createTestMessageTranslator();

const CURRENT_TIME = new Date("2026-10-08T02:00:00Z");

class GatedAiGenerator extends FakeAiGenerator {
  readonly entered = Promise.withResolvers<void>();
  readonly released = Promise.withResolvers<void>();

  override async generate<TTask extends AiTaskId>(
    input: AiGenerationRequest<TTask>,
  ): Promise<AiGeneration<AiTaskOutputs[TTask]>> {
    const result = await super.generate(input);
    this.entered.resolve();
    await this.released.promise;
    return result;
  }
}

class FailingSuggestionRepository extends DrizzleSuggestionRepository {
  override saveMany(suggestions: readonly Suggestion[]) {
    return super.saveMany(
      suggestions.map((suggestion) =>
        Suggestion.reconstitute({ ...suggestion.toPrimitives(), userId: "missing-ai-user" }),
      ),
    );
  }
}

describe("AI 유료 실행·저장·수락 정합성 (실제 PostgreSQL)", () => {
  const database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 8 }) });
  let client: TestDatabaseClient;
  let fixture: ReturnType<typeof createDatabaseTransactionFixture>;
  let memory: InMemoryCacheStore;
  let entitlement: EntitlementReaderAdapter;
  let suggestions: DrizzleSuggestionRepository;
  let activity: DrizzleSuggestionActivityReader;
  let reports: DrizzleAiReportRepository;
  let users: DrizzleUserRepository;
  let userId: string;
  let categoryId: number;

  beforeAll(async () => {
    client = await database.start();
  });
  beforeEach(async () => {
    suppressLogger();
    await database.cleanup();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(CURRENT_TIME);
    registeredAfterCommit.length = 0;
    fixture = createDatabaseTransactionFixture(client);
    memory = new InMemoryCacheStore({ defaultTtlMs: 600_000, maxItems: 20 });
    entitlement = new EntitlementReaderAdapter(
      new GetResolvedAccessUseCase({
        accessStateReader: new DrizzleAccessStateReader(fixture.transactionHost),
        entitlementCache: new EntitlementCacheAdapter(memory),
        clock: new DateClock(),
      }),
    );
    suggestions = new DrizzleSuggestionRepository(fixture.transactionHost);
    activity = new DrizzleSuggestionActivityReader(fixture.transactionHost);
    reports = new DrizzleAiReportRepository(fixture.transactionHost);
    users = new DrizzleUserRepository(fixture.transactionHost, new DateClock());
    userId = createEntityId();
    await client
      .insert(userTable)
      .values(createUserRowFixture({ id: userId, subscriptionStatus: "ACTIVE" }));
    const [category] = await client
      .insert(todoCategory)
      .values({
        userId,
        name: "독서",
        color: "#3B82F6",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        sortOrder: 0,
      })
      .returning();
    categoryId = requireRecord(category).id;
    await client.insert(todo).values(
      ["2026-10-01", "2026-10-02", "2026-10-03"].map((date) => {
        const { id: _id, ...row } = createTodoRowFixture({
          userId,
          categoryId,
          title: "책 읽기 10분",
          startDate: Temporal.PlainDate.from(date),
        });
        return row;
      }),
    );
    await new DrizzleSuggestionAnalysisRunRepository(fixture.transactionHost).save(
      SuggestionAnalysisRun.create({
        userId: UserId.reconstitute(userId),
        localDate: Temporal.PlainDate.from("2026-10-08"),
        trigger: "SCHEDULED",
        now: Temporal.Instant.from(CURRENT_TIME.toISOString()),
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    await database.stop();
  });

  const userMutationLock = {
    async lockById(id: UserId) {
      return (await users.findByIdForUpdate(id)) !== null;
    },
  };

  function generation(provider: FakeAiGenerator, repository = suggestions) {
    const logger = new Logger("AiGenerationIntegration");
    const clock = new DateClock();
    const pushDeviceVersions = new DrizzleClientAppVersionReader(fixture.transactionHost);
    const scheduledAiConsent = new CheckScheduledAiConsentUseCase({
      consentReader: new AiDataSharingConsentReaderAdapter(
        new GetAiDataSharingConsentUseCase({
          consentRepository: new DrizzleUserConsentRepository(fixture.transactionHost),
        }),
      ),
      clientAppVersion: {
        findLatestAppVersion: (owner) => pushDeviceVersions.findLatestAppVersion(owner),
      },
      clock,
    });
    const suggestionContext = new GetSuggestionContextUseCase({
      activityReader: activity,
      repeatingTitleReader: new DrizzleRepeatingTodoTitleReader(fixture.transactionHost),
      clock,
    });
    const analyze = new AnalyzeAndCreateSuggestionsUseCase({
      repository,
      runs: new DrizzleSuggestionAnalysisRunRepository(fixture.transactionHost),
      generator: provider,
      scheduledAiConsent,
      clock,
      suggestionContext,
      entitlementReader: entitlement,
      unitOfWork: fixture.uow,
      mutationLock: new PostgresMutationLockAdapter(fixture.transactionHost),
      userMutationLock,
      logger,
    });
    const draftReport = new DraftReportUseCase({
      aiReportRepository: reports,
      todoStatsReader: new DrizzleTodoStatsReader(
        fixture.transactionHost,
        new PostgresTimezoneReader(
          fixture.transactionHost,
          new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
        ),
      ),
      generator: provider,
      scheduledAiConsent,
      clock,
      logger,
    });
    const report = new GenerateReportUseCase({
      aiReportRepository: reports,
      draftReport,
      clock,
      entitlementReader: entitlement,
      unitOfWork: fixture.uow,
      userMutationLock,
      logger,
    });
    const notifications: { userId: string }[] = [];
    const reportProcessor = new ReportGenerationProcessor(
      report,
      clock,
      { dispatchReports: async () => {} },
      new InMemoryJobQueue(),
    );
    const suggestionProcessor = new SuggestionAnalysisProcessor(
      analyze,
      {
        execute: async (notification) => {
          notifications.push(notification);
          return null;
        },
      },
      new StubUserLocalePreferenceReader(),
      { dispatchAnalysis: async () => undefined },
      new InMemoryJobQueue(),
      clock,
      translator,
    );
    return { analyze, report, reportProcessor, suggestionProcessor, notifications };
  }

  function analyzeCommand() {
    return {
      userId,
      timezone: "Asia/Seoul",
      locale: "ko",
      localDate: Temporal.PlainDate.from("2026-10-08"),
      trigger: "SCHEDULED",
      isFinalAttempt: false,
    } as const;
  }

  async function executeWorker(kind: "report" | "suggestion", provider: FakeAiGenerator) {
    const flow = generation(provider);
    if (kind === "report") {
      provider.setRawResponse(createReportAiResponse());
      await flow.reportProcessor.process({
        name: AiReportJobName.GENERATE,
        data: { userId, timezone: "Asia/Seoul", reportType: "WEEKLY", locale: "ko" },
      });
    } else {
      provider.setRawResponse({ picks: [createSuggestionPick()] });
      await flow.suggestionProcessor.process({
        name: AiSuggestionJobName.ANALYZE,
        data: { userId, timezone: "Asia/Seoul", localDate: "2026-10-08", trigger: "SCHEDULED" },
      });
    }
    return flow;
  }

  type SuggestionSeed = Pick<
    SuggestionPrimitives,
    "title" | "daysOfWeek" | "reason" | "matchedTodos" | "expiresAt"
  >;

  async function seedSuggestions(seeds: readonly SuggestionSeed[]): Promise<number[]> {
    const ids = await suggestions.nextIds(seeds.length);
    const now = Temporal.Instant.from(CURRENT_TIME.toISOString());
    await suggestions.saveMany(
      seeds.map((seed, index) =>
        Suggestion.reconstitute({
          ...seed,
          id: ids[index]?.value ?? 0,
          userId,
          scheduledTime: null,
          confidence: 0.8,
          suggestedCategoryId: categoryId,
          status: "PENDING",
          createdAt: now,
          updatedAt: now,
          evidence: null,
        }),
      ),
    );
    return ids.map((id) => id.value);
  }

  async function patchUser(patch: Partial<User>) {
    await client.update(userTable).set(patch).where(eq(userTable.id, userId));
  }

  it.each([
    { timezone: "Asia/Seoul", expected: ["2026-09-24", "2026-10-08"] },
    { timezone: "America/Los_Angeles", expected: ["2026-09-23", "2026-09-24"] },
  ])(
    "$timezone 추천의 DATE 조회 범위는 UTC 날짜 대신 사용자 현지 날짜를 포함한다",
    async ({ timezone, expected }) => {
      // Given
      const at = Temporal.Instant.from("2026-10-07T15:30:00Z");
      await client.delete(todo).where(eq(todo.userId, userId));
      await client.insert(todo).values(
        ["2026-09-22", "2026-09-23", "2026-09-24", "2026-10-08", "2026-10-09"].map((date) => {
          const { id: _id, ...row } = createTodoRowFixture({
            userId,
            categoryId,
            title: date,
            startDate: Temporal.PlainDate.from(date),
            completed: true,
            completedAt: Temporal.Instant.from(`${date}T12:00:00Z`),
          });
          return row;
        }),
      );

      // When
      const todos = await activity.listRecentTodos(
        UserId.reconstitute(userId),
        suggestionAnalysisPeriod({ at, timezone: timezone }),
      );

      // Then
      expect(todos.map((todo) => todo.title)).toEqual(expected);
    },
  );

  async function counts() {
    const [reports, suggestions] = await Promise.all([
      client.$count(aiReport, eq(aiReport.userId, userId)),
      client.$count(suggestionTable, eq(suggestionTable.userId, userId)),
    ]);
    return { reports, suggestions };
  }

  it.each(["report", "suggestion"] as const)(
    "유효 ACTIVE 사용자에게 %s worker가 결과를 한 번 저장한다",
    async (kind) => {
      // Given
      const provider = new FakeAiGenerator();

      // When
      const flow = await executeWorker(kind, provider);

      // Then
      expect(provider.getCallCount()).toBe(1);
      expect(await counts()).toEqual(
        kind === "report" ? { reports: 1, suggestions: 0 } : { reports: 0, suggestions: 1 },
      );
      expect(flow.notifications).toHaveLength(kind === "suggestion" ? 1 : 0);
    },
  );

  it.each([
    { kind: "report" as const, offsetMs: -1, expected: { reports: 1, suggestions: 0 } },
    { kind: "report" as const, offsetMs: 0, expected: { reports: 0, suggestions: 0 } },
    { kind: "suggestion" as const, offsetMs: -1, expected: { reports: 0, suggestions: 1 } },
    { kind: "suggestion" as const, offsetMs: 0, expected: { reports: 0, suggestions: 0 } },
  ])(
    "보상 기간만 있는 사용자의 $kind worker는 끝나는 시각 $offsetMs ms에 sweep 전이라도 끝 시각부터 저장하지 않는다",
    async ({ kind, offsetMs, expected }) => {
      // Given
      const grantEndsAt = new Date(CURRENT_TIME.getTime() + 60_000);
      await patchUser({
        subscriptionStatus: "ACTIVE",
        subscriptionExpiresAt: instantFromDate(grantEndsAt),
      });
      vi.setSystemTime(new Date(grantEndsAt.getTime() + offsetMs));
      const provider = new FakeAiGenerator();

      // When
      await executeWorker(kind, provider);

      // Then
      expect(await counts()).toEqual(expected);
    },
  );

  it.each(["Asia/Seoul", "America/Los_Angeles"])(
    "%s 보고서는 저장된 DATE의 월요일·마지막 일요일을 해당 기간에 포함한다",
    async (timezone) => {
      // Given
      await client.insert(todo).values(
        [
          { date: "2026-09-27", completed: false },
          { date: "2026-09-28", completed: true },
          { date: "2026-10-04", completed: true },
        ].map(({ date, completed }) => {
          const { id: _id, ...row } = createTodoRowFixture({
            userId,
            categoryId,
            title: "주간 날짜 경계",
            startDate: Temporal.PlainDate.from(date),
            completed,
            completedAt: completed ? Temporal.Instant.from(`${date}T12:00:00Z`) : null,
          });
          return row;
        }),
      );
      const provider = new FakeAiGenerator();
      provider.setRawResponse(createReportAiResponse());

      // When
      const report = await generation(provider).report.execute({
        locale: "ko",
        userId,
        timezone,
        type: "WEEKLY",
      });

      // Then
      expect(report?.stats).toMatchObject({ totalTodos: 5, completedTodos: 2, completionRate: 40 });
      expect(report?.toPrimitives().dayPatterns.find((day) => day.day === "MON")?.total).toBe(1);
      expect(report?.toPrimitives().dayPatterns.find((day) => day.day === "WED")?.total).toBe(0);
      expect(report?.toPrimitives().dayPatterns.find((day) => day.day === "SUN")?.total).toBe(1);
    },
  );

  it.each([
    { subscriptionStatus: "FREE" },
    { subscriptionStatus: "EXPIRED" },
    { subscriptionStatus: "ACTIVE", status: "SUSPENDED", deletedAt: instantFromDate(CURRENT_TIME) },
    { role: "ADMIN", status: "SUSPENDED", deletedAt: instantFromDate(CURRENT_TIME) },
  ] satisfies Partial<User>[])(
    "구독 캐시가 ACTIVE여도 현재 $subscriptionStatus/$status 사용자의 worker는 실행하지 않는다",
    async (patch) => {
      // Given
      expect(await entitlement.can(UserId.reconstitute(userId), "AI_REPORT")).toBe(true);
      await patchUser(patch);
      expect(await entitlement.can(UserId.reconstitute(userId), "AI_REPORT")).toBe(true);

      // When
      for (const kind of ["report", "suggestion"] as const) {
        const provider = new FakeAiGenerator();
        const flow = await executeWorker(kind, provider);

        // Then
        expect(provider.getCallCount()).toBe(0);
        expect(flow.notifications).toHaveLength(0);
      }
      expect(await counts()).toEqual({ reports: 0, suggestions: 0 });
    },
  );

  it.each(["report", "suggestion"] as const)(
    "%s AI 응답 대기 중 FREE로 바뀌면 결과·알림을 저장하지 않는다",
    async (kind) => {
      // Given
      const provider = new GatedAiGenerator();
      const work = executeWorker(kind, provider);
      await Promise.race([
        provider.entered.promise,
        work.then(() => {
          throw new Error("AI 진입 전 종료");
        }),
      ]);

      // When
      try {
        await patchUser({ subscriptionStatus: "FREE" });
      } finally {
        provider.released.resolve();
      }
      const flow = await work;

      // Then
      expect(provider.getCallCount()).toBe(1);
      expect(await counts()).toEqual({ reports: 0, suggestions: 0 });
      expect(flow.notifications).toHaveLength(0);
    },
  );

  it("제안 교체 INSERT가 FK 실패하면 이전 PENDING·만료 행이 rollback된다", async () => {
    // Given
    await seedSuggestions([
      {
        title: "이전 제안",
        daysOfWeek: ["MON"],
        reason: "이전 기록",
        matchedTodos: [],
        expiresAt: Temporal.Instant.from("2026-10-22T00:00:00Z"),
      },
      {
        title: "만료 제안",
        daysOfWeek: ["TUE"],
        reason: "이전 기록",
        matchedTodos: [],
        expiresAt: Temporal.Instant.from("2026-10-01T00:00:00Z"),
      },
    ]);
    const before = await client.query.suggestion.findMany({
      where: { userId },
      orderBy: { id: "asc" },
    });
    const provider = new FakeAiGenerator();
    provider.setRawResponse({ picks: [createSuggestionPick()] });
    const flow = generation(provider, new FailingSuggestionRepository(fixture.transactionHost));

    // When
    const error = await flow.analyze.execute(analyzeCommand()).catch((failure: unknown) => failure);

    // Then
    expect(databaseSqlState(error)).toBe("23503");
    expect(
      await client.query.suggestion.findMany({
        where: { userId },
        orderBy: { id: "asc" },
      }),
    ).toEqual(before);
  });

  async function waitForLocks(count: number) {
    await vi.waitFor(
      async () => {
        const waiting = await client.execute<{ count: number }>(
          sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
        );
        expect(waiting.rows[0]?.count).toBe(count);
      },
      { timeout: 5000, interval: 10 },
    );
  }

  it("유료 해제 transaction이 사용자 잠금을 잡고 있으면 저장은 commit 뒤 새 권한을 읽는다", async () => {
    // Given
    const provider = new FakeAiGenerator();
    provider.setRawResponse({ picks: [createSuggestionPick()] });
    const acquired = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const changing = client.transaction(async (transaction) => {
      await transaction
        .update(userTable)
        .set({ subscriptionStatus: "FREE" })
        .where(eq(userTable.id, userId));
      acquired.resolve();
      await released.promise;
    });
    await Promise.race([
      acquired.promise,
      changing.then(() => {
        throw new Error("잠금 조기 종료");
      }),
    ]);

    // When
    const analysis = generation(provider).analyze.execute(analyzeCommand());
    try {
      await waitForLocks(1);
    } finally {
      released.resolve();
      await changing;
      await analysis;
    }

    // Then
    expect((await analysis)?.outcome).toBe("NOT_PREMIUM");
    expect(provider.getCallCount()).toBe(1);
    expect(await counts()).toEqual({ reports: 0, suggestions: 0 });
  });

  async function seedSuggestion(): Promise<number> {
    const [id] = await seedSuggestions([
      {
        title: "독서 5분",
        daysOfWeek: ["MON"],
        reason: "독서 기록 기반 제안",
        matchedTodos: ["독서"],
        expiresAt: Temporal.Instant.from("2026-10-22T00:00:00Z"),
      },
    ]);
    if (id == null) {
      throw new Error("제안 fixture 생성 실패");
    }
    return id;
  }

  async function statusOf(suggestionId: number) {
    const suggestion = await suggestions.findByIdAndUserId(
      SuggestionId.reconstitute(suggestionId),
      UserId.reconstitute(userId),
    );
    return suggestion?.status;
  }

  const registeredAfterCommit: AfterCommitTask[] = [];

  function action(todoCreator: Pick<StagedTodoCreatorPort, "stage">) {
    return new HandleSuggestionActionUseCase({
      repository: suggestions,
      todoCreator,
      entitlementReader: entitlement,
      logger: new Logger("AiActionIntegration"),
      unitOfWork: fixture.uow,
      userMutationLock,
      mutationLock: { acquire: async () => undefined },
      afterCommit: { register: (task) => registeredAfterCommit.push(task) },
      localePreferenceReader: new StubUserLocalePreferenceReader(),
      clock: new DateClock(),
    });
  }

  const creator: Pick<StagedTodoCreatorPort, "stage"> = {
    async stage(input) {
      const { id: _id, ...row } = createTodoRowFixture({
        userId: input.userId.value,
        categoryId: input.categoryId.value,
        title: input.title,
        startDate: Temporal.PlainDate.from("2026-10-12"),
      });
      await fixture.transactionHost.tx.insert(todo).values(row);
      return {
        todos: [createTodoReadModelFixture({ id: 1, userId: input.userId.value })],
        series: null,
        afterCommit: async () => undefined,
      };
    },
  };

  it("동시 수락 두 요청이 실제 잠금에서 대기해도 한 요청만 성공하고 Todo 한 개다", async () => {
    // Given
    const suggestionId = await seedSuggestion();
    const entered = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const holding = client.transaction(async (transaction) => {
      await transaction.execute(
        sql`SELECT "id" FROM "RecurringSuggestion" WHERE "id"=${suggestionId} FOR UPDATE`,
      );
      entered.resolve();
      await released.promise;
    });
    await Promise.race([
      entered.promise,
      holding.then(() => {
        throw new Error("잠금 조기 종료");
      }),
    ]);

    // When
    const useCase = action(creator);
    const outcomes = Promise.allSettled(
      [1, 2].map(() =>
        useCase.execute({
          userId,
          suggestionId,
          action: "accept",
          categoryId,
          timezone: "Asia/Seoul",
          startDate: "2026-10-12",
          endDate: "2026-10-12",
        }),
      ),
    );
    try {
      await waitForLocks(2);
    } finally {
      released.resolve();
      await holding;
      await outcomes;
    }

    // Then
    const result = await outcomes;
    expect(result.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(result.find((outcome) => outcome.status === "rejected")).toMatchObject({
      status: "rejected",
      reason: { errorCode: ErrorCode.AI_1306 },
    });
    expect(
      await client.$count(todo, and(eq(todo.userId, userId), eq(todo.title, "독서 5분"))),
    ).toBe(1);
    expect(await statusOf(suggestionId)).toBe("ACCEPTED");
  });

  it("수락 생성이 Todo INSERT 뒤 실패하면 상태와 Todo를 함께 rollback하고 다시 수락할 수 있다", async () => {
    // Given
    const suggestionId = await seedSuggestion();
    const failure = new Error("recurring creation interrupted");
    const input = {
      userId,
      suggestionId,
      action: "accept" as const,
      categoryId,
      timezone: "Asia/Seoul",
    };

    // When
    await expect(
      action({
        async stage(data) {
          await creator.stage(data);
          throw failure;
        },
      }).execute(input),
    ).rejects.toBe(failure);

    // Then
    expect(await statusOf(suggestionId)).toBe("PENDING");
    expect(
      await client.$count(todo, and(eq(todo.userId, userId), eq(todo.title, "독서 5분"))),
    ).toBe(0);
    expect(registeredAfterCommit).toEqual([]);
    await expect(action(creator).execute(input)).resolves.toMatchObject({ createdTodosCount: 1 });
    expect(await statusOf(suggestionId)).toBe("ACCEPTED");
    expect(registeredAfterCommit).toHaveLength(1);
  });
});
