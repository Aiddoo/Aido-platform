import { AiReportId } from "#api/modules/ai-assistance/ai-reports/domain/ai-report-id.vo";
import { DrizzleAiReportRepository } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-ai-report.repository";
import { aiReport, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { describeAiReportRepositoryContract } from "#test/contracts/ai-assistance/ai-report-repository.contract";
import { createAiReportRowFixture } from "#test/fixtures/ai-assistance/ai-report-row.fixture";
import {
  AI_REPORT_FIXTURE_USER_ID,
  AI_REPORT_FIXTURE_OTHER_USER_ID,
} from "#test/fixtures/ai-assistance/ai-report.fixture";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

describe("DrizzleAiReportRepository (실제 PostgreSQL)", () => {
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
        createUserRowFixture({ id: AI_REPORT_FIXTURE_USER_ID }),
        createUserRowFixture({ id: AI_REPORT_FIXTURE_OTHER_USER_ID }),
      ]);
  });

  afterAll(async () => {
    await database.stop();
  });

  it("그림과 날짜별 기록이 없던 리포트는 기존 집계만 그대로 읽는다", async () => {
    // Given
    const repository = new DrizzleAiReportRepository(
      createDatabaseTransactionFixture(client).transactionHost,
    );
    const row = createAiReportRowFixture();
    await client.insert(aiReport).values(row);

    // When
    const found = await repository.findByIdAndUserId(
      AiReportId.reconstitute(row.id),
      UserId.reconstitute(row.userId),
    );

    // Then
    expect(found?.toPrimitives()).toMatchObject({
      stats: row.stats,
      categoryBreakdown: [
        { name: "업무", color: "#FF0000", icon: null, total: 5, completed: 4, rate: 80 },
      ],
      dayPatterns: row.dayPatterns,
      timePatterns: row.timePatterns,
      dailyCompletions: null,
      aiTips: [],
      contentSource: null,
    });
  });

  describeAiReportRepositoryContract(
    async () =>
      new DrizzleAiReportRepository(createDatabaseTransactionFixture(client).transactionHost),
  );
});
