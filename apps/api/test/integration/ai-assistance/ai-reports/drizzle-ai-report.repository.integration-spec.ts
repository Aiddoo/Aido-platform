import { eq } from "drizzle-orm";

import { DrizzleAiReportRepository } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-ai-report.repository";
import { aiReport, user } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { describeAiReportRepositoryContract } from "#test/contracts/ai-assistance/ai-report-repository.contract";
import {
  AI_REPORT_FIXTURE_USER_ID,
  AI_REPORT_FIXTURE_OTHER_USER_ID,
  createAiReportFixture,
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

  it("그림 칸이 생기기 전에 저장한 카테고리 집계는 그림 없음으로 읽는다", async () => {
    // Given
    const repository = new DrizzleAiReportRepository(
      createDatabaseTransactionFixture(client).transactionHost,
    );
    const report = createAiReportFixture({ id: (await repository.nextId()).value });
    await repository.save(report);
    const stored = { name: "업무", color: "#FF0000", total: 5, completed: 4, rate: 80 };
    await client
      .update(aiReport)
      .set({ categoryBreakdown: [stored] })
      .where(eq(aiReport.id, report.id.value));

    // When
    const found = await repository.findByIdAndUserId(
      report.id,
      UserId.reconstitute(AI_REPORT_FIXTURE_USER_ID),
    );

    // Then
    expect(found?.toPrimitives().categoryBreakdown).toEqual([{ ...stored, icon: null }]);
  });

  describeAiReportRepositoryContract(
    async () =>
      new DrizzleAiReportRepository(createDatabaseTransactionFixture(client).transactionHost),
  );
});
