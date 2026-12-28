import { eq } from "drizzle-orm";

import type {
  AiGenerationRequest,
  AiTaskId,
  AiTaskOutputs,
} from "#api/modules/ai-assistance/ai-generations/application/ports/ai-generator.port";
import { ResolveRequestLocaleUseCase } from "#api/modules/ai-assistance/ai-generations/application/use-cases/resolve-request-locale.use-case";
import type { AiGeneration } from "#api/modules/ai-assistance/ai-generations/domain/ai-generation.aggregate";
import { CreateFirstReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/create-first-report.use-case";
import { DraftReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/draft-report.use-case";
import { GenerateReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/generate-report.use-case";
import { DrizzleAiReportRepository } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-ai-report.repository";
import { DrizzleTodoStatsReader } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-todo-stats.reader";
import { DrizzleUserRepository } from "#api/modules/identity/users/infrastructure/persistence/drizzle-user.repository";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { requireRecord } from "#api/platform/database/database-error.util";
import { PostgresTimezoneReader } from "#api/platform/database/postgres-timezone.reader";
import { aiReport, todo, todoCategory, user } from "#api/platform/database/schema/index";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import { StubUserLocalePreferenceReader } from "#test/doubles/ai-assistance/stub-ai-parsing-readers";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { RecordingApplicationLogger } from "#test/doubles/platform/recording-application-logger";
import { createReportAiResponse } from "#test/fixtures/ai-assistance/ai-response.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createTodoRowFixture } from "#test/fixtures/planning/todo-row.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

// 서울은 10월 12일 월요일 00:30, LA는 아직 11일 일요일이라 두 시간대의 지난주가 다르다
const WEEK_BOUNDARY = Temporal.Instant.from("2026-10-11T15:30:00Z");
const SEOUL_LAST_WEEK = "2026-10-07";
const LOS_ANGELES_LAST_WEEK = "2026-10-01";

/** 부른 요청이 모두 AI 응답을 기다릴 때까지 붙잡았다가 한꺼번에 놓는다 */
class GatedAiGenerator extends FakeAiGenerator {
  readonly released = Promise.withResolvers<void>();

  override async generate<TTask extends AiTaskId>(
    input: AiGenerationRequest<TTask>,
  ): Promise<AiGeneration<AiTaskOutputs[TTask]>> {
    this.setRawResponse(createReportAiResponse());
    const result = await super.generate(input);
    await this.released.promise;
    return result;
  }
}

describe("첫 리포트를 만드는 요청이 겹칠 때 (실제 PostgreSQL)", () => {
  const database = new TestDatabase({ createClient: (url) => createTestClient(url, { max: 8 }) });
  let client: TestDatabaseClient;
  let userId: string;

  beforeAll(async () => {
    client = await database.start();
  });

  beforeEach(async () => {
    await database.cleanup();
    userId = createEntityId();
    await client
      .insert(user)
      .values(createUserRowFixture({ id: userId, subscriptionStatus: "ACTIVE" }));
    const [category] = await client
      .insert(todoCategory)
      .values({ userId, name: "독서", color: "#3B82F6", updatedAt: WEEK_BOUNDARY, sortOrder: 0 })
      .returning();
    const categoryId = requireRecord(category).id;
    await client.insert(todo).values(
      [SEOUL_LAST_WEEK, LOS_ANGELES_LAST_WEEK].map((date) => {
        const { id: _id, ...row } = createTodoRowFixture({
          userId,
          categoryId,
          startDate: Temporal.PlainDate.from(date),
        });
        return row;
      }),
    );
  });

  afterAll(async () => {
    await database.stop();
  });

  // 서버 하나에 해당하는 조립. 여러 번 부르면 배포 중에 함께 뜬 서버들이 된다
  function createServer(generator: FakeAiGenerator) {
    const { transactionHost, uow: unitOfWork } = createDatabaseTransactionFixture(client);
    const clock = new FixedClock(WEEK_BOUNDARY);
    const logger = new RecordingApplicationLogger();
    const aiReportRepository = new DrizzleAiReportRepository(transactionHost);
    const userMutationLock = new DrizzleUserRepository(transactionHost, clock);
    const draftReport = new DraftReportUseCase({
      aiReportRepository,
      todoStatsReader: new DrizzleTodoStatsReader(
        transactionHost,
        new PostgresTimezoneReader(
          transactionHost,
          new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
        ),
      ),
      generator,
      scheduledAiConsent: { execute: async () => ({ allowed: true, agreedVersion: null }) },
      clock,
      logger,
    });
    const shared = { aiReportRepository, draftReport, userMutationLock, unitOfWork, clock, logger };
    const firstReport = new CreateFirstReportUseCase({
      ...shared,
      requestLocaleResolver: new ResolveRequestLocaleUseCase({
        localePreferenceReader: new StubUserLocalePreferenceReader(),
      }),
    });
    const weeklyReport = new GenerateReportUseCase({
      ...shared,
      entitlementReader: { canInTransaction: async () => true },
    });
    return {
      createFirst: (timezone: string) =>
        firstReport.execute({ userId, timezone, requestedLocale: "ko", appVersion: "2.0.0" }),
      runWeeklyJob: () =>
        weeklyReport.execute({ userId, timezone: "Asia/Seoul", type: "WEEKLY", locale: "ko" }),
    };
  }

  async function savedReportIds(): Promise<number[]> {
    const rows = await client
      .select({ id: aiReport.id })
      .from(aiReport)
      .where(eq(aiReport.userId, userId));
    return rows.map((row) => row.id);
  }

  async function waitForAiCalls(generator: FakeAiGenerator, count: number) {
    await vi.waitFor(() => expect(generator.getCallCount()).toBe(count), { timeout: 5000 });
  }

  it("시간대가 달라 지난주가 다른 두 요청도 한 건만 저장하고 같은 리포트를 받는다", async () => {
    // Given
    const generator = new GatedAiGenerator();
    const requests = Promise.all([
      createServer(generator).createFirst("Asia/Seoul"),
      createServer(generator).createFirst("America/Los_Angeles"),
    ]);
    await waitForAiCalls(generator, 2);

    // When
    generator.released.resolve();
    const results = await requests;

    // Then
    const saved = await savedReportIds();
    expect(saved).toHaveLength(1);
    expect(results.map(({ report }) => report.id.value)).toEqual([saved[0], saved[0]]);
  });

  it("월요일 주간 작업과 겹쳐도 한 건만 저장하고 사용자는 그 리포트를 받는다", async () => {
    // Given
    const generator = new GatedAiGenerator();
    const request = createServer(generator).createFirst("Asia/Seoul");
    const job = createServer(generator).runWeeklyJob();
    await waitForAiCalls(generator, 2);

    // When
    generator.released.resolve();
    const [{ report }] = await Promise.all([request, job]);

    // Then
    expect(await savedReportIds()).toEqual([report.id.value]);
  });

  it("첫 리포트를 만든 주는 나중에 프리미엄이 되어도 주간 작업이 건너뛴다", async () => {
    // Given
    const generator = new GatedAiGenerator();
    generator.released.resolve();
    const { report } = await createServer(generator).createFirst("Asia/Seoul");

    // When
    const weekly = await createServer(generator).runWeeklyJob();

    // Then
    expect(weekly).toBeNull();
    expect(await savedReportIds()).toEqual([report.id.value]);
  });

  it("AI 응답을 기다리다 서버가 죽으면 남은 것이 없어 다른 서버에서 처음부터 만든다", async () => {
    // Given
    const deadGenerator = new GatedAiGenerator();
    const lost = createServer(deadGenerator).createFirst("Asia/Seoul");
    await waitForAiCalls(deadGenerator, 1);
    const savedBeforeRetry = await savedReportIds();
    const generator = new GatedAiGenerator();
    generator.released.resolve();

    // When
    const { report } = await createServer(generator).createFirst("Asia/Seoul");

    // Then
    expect(savedBeforeRetry).toEqual([]);
    expect(await savedReportIds()).toEqual([report.id.value]);

    // When
    // 죽은 줄 알았던 요청이 늦게 끝나도 새로 저장하지 않는다
    deadGenerator.released.resolve();
    const late = await lost;

    // Then
    expect(late.report.id.value).toBe(report.id.value);
    expect(await savedReportIds()).toEqual([report.id.value]);
  });
});
