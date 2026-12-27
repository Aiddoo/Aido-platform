import {
  aiReportListResponseSchema,
  aiReportResponseSchema,
  reportStatusResponseSchema,
} from "@aido/api/contracts/ai/v1";
import { ErrorCode } from "@aido/api/errors";
import { AI_DATA_SHARING_CONSENT, SUPPORTED_LOCALES } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";
import { range } from "es-toolkit";
import request from "supertest";
import { assert } from "vitest";

import { EntitlementCacheKey } from "#api/modules/access/feature-grants/infrastructure/cache/entitlement-cache.keyspace";
import { AiGeneratorPort } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import { AiReportRepositoryPort } from "#api/modules/ai-assistance/ai-reports/application/ports/ai-report.repository.port";
import { GenerateReportUseCase } from "#api/modules/ai-assistance/ai-reports/application/use-cases/generate-report.use-case";
import { toAiReportResponse } from "#api/modules/ai-assistance/ai-reports/presentation/http/v1/ai-report-response.mapper";
import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { todo, todoCategory, user as userTable } from "#api/platform/database/schema/index";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { createAiReportFixture } from "#test/fixtures/ai-assistance/ai-report.fixture";
import { createReportAiResponse } from "#test/fixtures/ai-assistance/ai-response.fixture";
import { createTodoRowFixture } from "#test/fixtures/planning/todo-row.fixture";

describe("AI 리포트 E2E", () => {
  let testContext: E2eTestContext;
  let fakeAiGenerator: FakeAiGenerator;

  beforeAll(async () => {
    fakeAiGenerator = new FakeAiGenerator();

    testContext = await createE2eApp({
      customizeBuilder: (builder) =>
        builder.overrideProvider(AiGeneratorPort).useValue(fakeAiGenerator),
      additionalResetters: [() => fakeAiGenerator.clear()],
    });
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  /** 프리미엄 사용자를 생성하고 토큰을 반환하는 헬퍼 */
  async function createPremiumUser(email: string, password: string) {
    const user = await testContext.helpers.createVerifiedUser(email, password);
    await testContext.testDatabase
      .getClient()
      .update(userTable)
      .set({ subscriptionStatus: "ACTIVE" })
      .where(eq(userTable.id, user.userId));
    const cacheService = testContext.module.get(CacheStorePort);
    await cacheService.del(EntitlementCacheKey.subscription(user.userId));
    return user;
  }

  describe("GET /ai/reports/status", () => {
    it("200: 다음 리포트 예정일을 포함한 상태를 반환해야 한다", async () => {
      // Given
      const user = await createPremiumUser("ai-report-status@example.com", "Test1234!");

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/ai/reports/status")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-Timezone", "Asia/Seoul");

      // Then
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      const status = response.body.data.status;
      expect(status.nextWeeklyAt).toBeDefined();
      expect(status.nextMonthlyAt).toBeDefined();
      expect(status.daysUntilWeekly).toBeGreaterThanOrEqual(0);
      expect(status.daysUntilMonthly).toBeGreaterThanOrEqual(0);
      expect(status.latestWeekly).toBeNull();
      expect(status.latestMonthly).toBeNull();
    });
  });

  describe("GET /ai/reports", () => {
    it("200: 빈 리포트 목록을 반환해야 한다 (초기 상태)", async () => {
      // Given
      const user = await createPremiumUser("ai-report-list@example.com", "Test1234!");

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/ai/reports")
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.reports).toEqual([]);
    });

    it("200: type 필터를 적용하여 조회할 수 있어야 한다", async () => {
      // Given
      const user = await createPremiumUser("ai-report-filter@example.com", "Test1234!");

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/ai/reports?type=WEEKLY&limit=5")
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(200);
      expect(response.body.data.reports).toEqual([]);
    });

    it("200: 커서 없이 부르는 출시 앱은 최신 10개를 그대로 받고, 커서로 부르면 그 뒤를 이어 받는다", async () => {
      // Given
      const user = await createPremiumUser("ai-report-pages@example.com", "Test1234!");
      const repository = testContext.module.get(AiReportRepositoryPort);
      const generatedAt = Temporal.Instant.from("2026-01-05T00:00:00Z");
      for (const period of range(1, 13)) {
        const { value: id } = await repository.nextId();
        await repository.save(
          createAiReportFixture({
            id,
            userId: user.userId,
            period,
            generatedAt: generatedAt.add({ hours: period }),
          }),
        );
      }
      const listReports = (query: string) =>
        request(testContext.app.getHttpServer())
          .get(`/v1/ai/reports?${query}`)
          .set("Authorization", `Bearer ${user.accessToken}`);

      // When
      const released = await listReports("type=WEEKLY&limit=10");
      const firstPage = aiReportListResponseSchema.parse(released.body.data);
      const next = await listReports(
        `type=WEEKLY&limit=10&cursor=${firstPage.pagination.nextCursor}`,
      );
      const nextPage = aiReportListResponseSchema.parse(next.body.data);

      // Then
      expect(firstPage.reports.map((report) => report.period)).toEqual(range(12, 2, -1));
      expect(firstPage.pagination).toMatchObject({ hasNext: true, size: 10 });
      expect(nextPage.reports.map((report) => report.period)).toEqual([2, 1]);
      expect(nextPage.pagination).toEqual({ nextCursor: null, hasNext: false, size: 10 });
    });
  });

  describe("GET /ai/reports/:id", () => {
    it("404: 존재하지 않는 리포트 조회 시 에러를 반환해야 한다", async () => {
      // Given
      const user = await createPremiumUser("ai-report-404@example.com", "Test1234!");

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/ai/reports/99999")
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("AI_1304");
    });

    it("400: 유효하지 않은 ID 형식 시 에러를 반환해야 한다", async () => {
      // Given
      const user = await createPremiumUser("ai-report-invalid@example.com", "Test1234!");

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/ai/reports/invalid")
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(400);
    });
  });

  /** 서울 기준 지난 주(7일 전 같은 요일)에 할 일 하나를 기록한다. 활동이 없으면 LLM을 부르지 않는다. */
  async function seedLastWeekTodo(userId: string) {
    const client = testContext.testDatabase.getClient();
    const [category] = await client
      .insert(todoCategory)
      .values({
        userId,
        name: "업무",
        color: "#3B82F6",
        icon: "paw",
        updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        sortOrder: 99,
      })
      .returning();
    assert.exists(category);
    const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const seoulDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
    const { id: _id, ...row } = createTodoRowFixture({
      userId,
      categoryId: category.id,
      title: "주간 리포트 기록",
      startDate: Temporal.PlainDate.from(seoulDate.format(lastWeek)),
    });
    await client.insert(todo).values(row);
  }

  it.each(SUPPORTED_LOCALES)(
    "%s 리포트는 실제 생성·저장 후 소유자 HTTP에 같은 문구로 전달된다",
    async (locale) => {
      // Given
      const user = await createPremiumUser(`ai-report-${locale}@example.com`, "Test1234!");
      const raw = createReportAiResponse(locale);
      fakeAiGenerator.setRawResponse(raw);
      await seedLastWeekTodo(user.userId);

      // When
      const report = await testContext.module
        .get(GenerateReportUseCase)
        .execute({ userId: user.userId, timezone: "Asia/Seoul", type: "WEEKLY", locale });
      assert.exists(report);
      const response = await request(testContext.app.getHttpServer())
        .get(`/v1/ai/reports/${report.id.value}`)
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(200);
      expect(response.body.data.report.aiSummary).toBe(raw.insight);
      expect(response.body.data.report.aiTips).toEqual(raw.tips);
      expect(response.body.data.report.categoryBreakdown).toMatchObject([
        { name: "업무", icon: "paw" },
      ]);
      // 라벨의 올해는 저장 시간대(테스트 사용자는 기본값 UTC)로 정한다
      expect(response.body.data.report.periodLabel).toBe(
        toAiReportResponse(report, Temporal.Now.plainDateISO("UTC")).periodLabel,
      );
      expect(fakeAiGenerator.getCallCount()).toBe(1);
      const stored = await testContext.testDatabase
        .getClient()
        .query.aiReport.findFirst({ where: { id: report.id.value } });
      expect(stored).toMatchObject({ locale, contentSource: "AI", promptVersion: "report@5" });

      // When
      const other = await createPremiumUser(`ai-report-other-${locale}@example.com`, "Test1234!");
      const denied = await request(testContext.app.getHttpServer())
        .get(`/v1/ai/reports/${report.id.value}`)
        .set("Authorization", `Bearer ${other.accessToken}`);

      // Then
      expect(denied.status).toBe(404);
      expect(denied.body.error.code).toBe("AI_1304");
    },
  );

  describe("무료 첫 리포트", () => {
    let accessToken: string;
    let userId: string;

    beforeEach(async () => {
      const user = await testContext.helpers.createVerifiedUser(
        "ai-report-first@example.com",
        "Test1234!",
      );
      accessToken = user.accessToken;
      userId = user.userId;
    });

    const send = (method: "get" | "post", path: string, appVersion = "2.0.0") =>
      request(testContext.app.getHttpServer())
        [method](`/v1/ai/reports${path}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .set("X-Timezone", "Asia/Seoul")
        .set("X-App-Version", appVersion);

    const agreeToAi = () =>
      request(testContext.app.getHttpServer())
        .patch("/v1/auth/consent/ai-data-sharing")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ agreed: true, version: AI_DATA_SHARING_CONSENT.VERSION })
        .expect(200);

    const readFirstReport = async () => {
      const response = await send("get", "/status").expect(200);
      return reportStatusResponseSchema.parse(response.body.data).status.firstReport;
    };

    it("무료 사용자가 만들면 상태가 USED가 되고 그 리포트만 열린다", async () => {
      // Given
      await agreeToAi();
      await seedLastWeekTodo(userId);
      fakeAiGenerator.setRawResponse(createReportAiResponse("ko"));
      expect(await readFirstReport()).toEqual({ state: "AVAILABLE", reportId: null });

      // When
      const created = await send("post", "/first");
      const again = await send("post", "/first");

      // Then
      expect(created.status).toBe(200);
      const { report } = aiReportResponseSchema.parse(created.body.data);
      expect(report).toMatchObject({ type: "WEEKLY", aiContentSource: "AI" });
      expect(aiReportResponseSchema.parse(again.body.data).report.id).toBe(report.id);
      expect(await readFirstReport()).toEqual({ state: "USED", reportId: report.id });

      // When
      const repository = testContext.module.get(AiReportRepositoryPort);
      const { value: secondId } = await repository.nextId();
      await repository.save(
        createAiReportFixture({
          id: secondId,
          userId,
          type: "MONTHLY",
          generatedAt: Temporal.Now.instant().add({ hours: 1 }),
        }),
      );
      const first = await send("get", `/${report.id}`);
      const second = await send("get", `/${secondId}`);
      const list = await send("get", "");

      // Then
      expect(first.status).toBe(200);
      for (const denied of [second, list]) {
        expect(denied.status).toBe(403);
        expect(denied.body.error.code).toBe(ErrorCode.AI_1308);
      }
    });

    it("AI 동의가 없으면 AI_1311, 지난주 기록이 없으면 AI_1319이고 기회가 남는다", async () => {
      // When
      const withoutConsent = await send("post", "/first");

      // Then
      expect(withoutConsent.status).toBe(403);
      expect(withoutConsent.body.error.code).toBe(ErrorCode.AI_1311);
      expect(await readFirstReport()).toEqual({ state: "NO_ACTIVITY", reportId: null });

      // When
      await agreeToAi();
      const withoutTodos = await send("post", "/first");

      // Then
      expect(withoutTodos.status).toBe(409);
      expect(withoutTodos.body.error.code).toBe(ErrorCode.AI_1319);
      expect((await readFirstReport()).state).toBe("NO_ACTIVITY");

      // When
      await seedLastWeekTodo(userId);

      // Then
      expect((await readFirstReport()).state).toBe("AVAILABLE");
      expect(fakeAiGenerator.getCallCount()).toBe(0);
    });

    it("1.19.0 앱의 무료 사용자는 상태·상세·만들기 모두 지금과 같은 AI_1308이다", async () => {
      // Given
      await agreeToAi();
      await seedLastWeekTodo(userId);
      fakeAiGenerator.setRawResponse(createReportAiResponse("ko"));
      const created = await send("post", "/first").expect(200);
      const { report } = aiReportResponseSchema.parse(created.body.data);

      // When
      const responses = [
        await send("get", "/status", "1.19.0"),
        await send("get", `/${report.id}`, "1.19.0"),
        await send("post", "/first", "1.19.0"),
      ];

      // Then
      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe(ErrorCode.AI_1308);
      }
    });
  });

  it("비프리미엄 리포트 조회는 없는 ID보다 AI_1308을 우선한다", async () => {
    // Given
    const user = await testContext.helpers.createVerifiedUser(
      "ai-report-free@example.com",
      "Test1234!",
    );
    // When
    for (const route of ["/v1/ai/reports/status", "/v1/ai/reports", "/v1/ai/reports/999999"]) {
      const response = await request(testContext.app.getHttpServer())
        .get(route)
        .set("Authorization", `Bearer ${user.accessToken}`);
      // Then
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("AI_1308");
    }
    expect(fakeAiGenerator.getCallCount()).toBe(0);
  });

  it("구독이 끝난 사용자는 리포트 목록·상세가 AI_1308이고 저장된 리포트는 남는다", async () => {
    // Given
    const user = await createPremiumUser("ai-report-expired@example.com", "Test1234!");
    fakeAiGenerator.setRawResponse(createReportAiResponse("ko"));
    await seedLastWeekTodo(user.userId);
    const report = await testContext.module
      .get(GenerateReportUseCase)
      .execute({ userId: user.userId, timezone: "Asia/Seoul", type: "WEEKLY", locale: "ko" });
    assert.exists(report);
    await testContext.testDatabase
      .getClient()
      .update(userTable)
      .set({ subscriptionStatus: "EXPIRED" })
      .where(eq(userTable.id, user.userId));
    await testContext.module.get(CacheStorePort).del(EntitlementCacheKey.subscription(user.userId));

    // When
    for (const route of ["/v1/ai/reports", `/v1/ai/reports/${report.id.value}`]) {
      const response = await request(testContext.app.getHttpServer())
        .get(route)
        .set("Authorization", `Bearer ${user.accessToken}`);

      // Then
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("AI_1308");
    }
    const stored = await testContext.testDatabase
      .getClient()
      .query.aiReport.findFirst({ where: { id: report.id.value } });
    expect(stored).toBeDefined();
  });
});
