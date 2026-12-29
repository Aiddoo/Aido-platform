/**
 * AI 데이터 처리 동의 E2E 테스트
 *
 * 동의 저장·철회 API와, 1.13.0 이상 앱만 동의 없이 AI를 쓸 수 없게 하는 X-App-Version 경계를
 * 실제 앱과 PostgreSQL로 확인한다. 공급자는 FakeAiGenerator로 막는다.
 */

import { ErrorCode } from "@aido/api/errors";
import { AI_DATA_SHARING_CONSENT, PLAN_CATALOG } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";
import request from "supertest";

import { AiGeneratorPort } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import { AiDataSharingConsentReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { quotaCharge, user as userTable } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import { StubAiDataSharingConsentReader } from "#test/doubles/ai-assistance/stub-ai-data-sharing-consent.reader";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import type { VerifiedUser } from "#test/e2e/helpers/e2e-helpers";

describe("AI 데이터 처리 동의 E2E", () => {
  let testContext: E2eTestContext;
  let fakeAiGenerator: FakeAiGenerator;
  let user: VerifiedUser;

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
    user = await testContext.helpers.createVerifiedUser("ai-consent@example.com", "Test1234!");
    fakeAiGenerator.setResponse({
      title: "팀 미팅",
      date: { kind: "OFFSET_DAYS", amount: 1 },
      time: { hour: 3, minute: 0, meridiem: "PM" },
    });
  });

  function parseTodo(appVersion?: string, text = "내일 오후 3시에 팀 미팅") {
    const call = request(testContext.app.getHttpServer())
      .post("/v1/ai/parse-todo")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .set("X-Timezone", "Asia/Seoul");
    return (appVersion == null ? call : call.set("X-App-Version", appVersion)).send({ text });
  }

  async function setUsage(aiUsageCount: number) {
    await testContext.testDatabase
      .getClient()
      .update(userTable)
      .set({ aiUsageCount, aiUsageResetAt: Temporal.Now.instant() })
      .where(eq(userTable.id, user.userId));
  }

  function answerConsent(agreed: boolean, version: string = AI_DATA_SHARING_CONSENT.VERSION) {
    return request(testContext.app.getHttpServer())
      .patch("/v1/auth/consent/ai-data-sharing")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ agreed, version });
  }

  it("1.13.0 앱은 동의하기 전 AI_1311을 받고 사용량도 차감하지 않으며 공급자를 부르지 않는다", async () => {
    // When
    const response = await parseTodo("1.13.0");

    // Then
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("AI_1311");
    expect(fakeAiGenerator.getCallCount()).toBe(0);
    const usage = await request(testContext.app.getHttpServer())
      .get("/v1/ai/usage")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);
    expect(usage.body.data.data.used).toBe(0);
  });

  it.each([
    { path: "/v1/ai/parse-todo", body: { text: "내일 회의" } },
    { path: "/v1/ai/parse-memo", body: { content: "회의록 보내기", categoryId: 1 } },
    { path: "/v1/quick-plans", body: { text: "회의록 보내기", source: "TEXT" } },
    {
      path: "/v1/voice-notes/digest",
      body: { text: "회의록을 보냅니다.", durationSeconds: 60, segments: [] },
    },
  ])(
    "[$path] 가드 통과 후 동의가 없으면 요청 버전에 따라 AI_1311로 막고 예약을 환불한다",
    async ({ path, body }) => {
      // Given
      const initial = new StubAiDataSharingConsentReader();
      initial.decision = "AGREED";
      const reader = testContext.module.get(AiDataSharingConsentReaderPort);
      vi.spyOn(reader, "getAiDataSharingConsent").mockResolvedValueOnce(
        await initial.getAiDataSharingConsent(UserId.reconstitute(user.userId)),
      );

      // When
      const response = await request(testContext.app.getHttpServer())
        .post(path)
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-App-Version", "1.19.0")
        .set("Idempotency-Key", "consent-change")
        .send(body);

      // Then
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe(ErrorCode.AI_1311);
      expect(fakeAiGenerator.getCallCount()).toBe(0);
      const charges = await testContext.testDatabase
        .getClient()
        .select({ status: quotaCharge.status, refundReason: quotaCharge.refundReason })
        .from(quotaCharge)
        .where(eq(quotaCharge.userId, user.userId));
      expect(charges).toEqual([{ status: "REFUNDED", refundReason: "FAILED" }]);
    },
  );

  it.each([1, 501])(
    "한도를 다 쓴 1.13.0 앱이 동의 전에 %i자를 보내면 동의 오류를 먼저 받는다",
    async (length) => {
      // Given
      await setUsage(PLAN_CATALOG.AI_PARSE.free);

      // When
      const response = await parseTodo("1.13.0", "가".repeat(length));

      // Then
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe(ErrorCode.AI_1311);
      expect(fakeAiGenerator.getCallCount()).toBe(0);
    },
  );

  it.each([
    {
      used: PLAN_CATALOG.AI_PARSE.free,
      status: 429,
      error: {
        code: ErrorCode.AI_1303,
        details: {
          charged: false,
          featureQuota: { feature: "AI_PARSE", used: PLAN_CATALOG.AI_PARSE.free, remaining: 0 },
        },
      },
    },
    { used: 0, status: 400, error: { code: ErrorCode.SYS_0002 } },
  ])(
    "동의한 1.14.2 앱이 501자를 보내면 사용량 [$used]에서 [$status]를 받고 차감되지 않는다",
    async ({ used, status, error }) => {
      // Given
      await answerConsent(true, "2026-10-26").expect(200);
      await setUsage(used);

      // When
      const response = await parseTodo("1.14.2", "가".repeat(501));

      // Then
      expect(response.status).toBe(status);
      expect(response.body.error).toMatchObject(error);
      expect(fakeAiGenerator.getCallCount()).toBe(0);
      const usage = await request(testContext.app.getHttpServer())
        .get("/v1/ai/usage")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);
      expect(usage.body.data.data.used).toBe(used);
    },
  );

  it.each([
    { consent: false, used: PLAN_CATALOG.AI_PARSE.free, status: 403, code: ErrorCode.AI_1311 },
    { consent: true, used: PLAN_CATALOG.AI_PARSE.free, status: 429, code: ErrorCode.AI_1303 },
    { consent: true, used: 0, status: 400, code: ErrorCode.SYS_0002 },
  ])(
    "1.19.0 앱의 빈 메모는 동의 $consent, 사용량 $used일 때 $code를 반환한다",
    async ({ consent, used, status, code }) => {
      // Given
      if (consent) {
        await answerConsent(true).expect(200);
      }
      await setUsage(used);

      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/ai/parse-memo")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-App-Version", "1.19.0")
        .set("X-Timezone", "Asia/Seoul")
        .send({ content: "", categoryId: 1 });

      // Then
      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(code);
      expect(fakeAiGenerator.getCallCount()).toBe(0);
      const usage = await request(testContext.app.getHttpServer())
        .get("/v1/ai/usage")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);
      expect(usage.body.data.data.used).toBe(used);
    },
  );

  it("동의하면 1.13.0 앱의 AI 요청을 처리하고 동의 조회에 상태가 보인다", async () => {
    // Given
    const answered = await answerConsent(true).expect(200);

    // When
    const response = await parseTodo("1.13.0");

    // Then
    expect(answered.body.data).toMatchObject({
      aiDataSharingDecision: "AGREED",
      aiDataSharingConsentVersion: AI_DATA_SHARING_CONSENT.VERSION,
    });
    expect(response.status).toBe(200);
    const consent = await request(testContext.app.getHttpServer())
      .get("/v1/auth/consent")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .expect(200);
    expect(consent.body.data.aiDataSharingDecision).toBe("AGREED");
  });

  it("동의 화면이 없는 1.12.1 앱과 버전 헤더가 없는 요청은 답하지 않은 사용자도 그대로 처리한다", async () => {
    // When
    const legacy = await parseTodo("1.12.1");
    const withoutHeader = await parseTodo();

    // Then
    expect(legacy.status).toBe(200);
    expect(withoutHeader.status).toBe(200);
  });

  it("철회하면 구 앱에서도 AI를 쓰지 않는다", async () => {
    // Given
    await answerConsent(true).expect(200);
    const withdrawn = await answerConsent(false).expect(200);

    // When
    const legacy = await parseTodo("1.12.1");

    // Then
    expect(withdrawn.body.data).toMatchObject({
      aiDataSharingDecision: "DECLINED",
      aiDataSharingAgreedAt: null,
    });
    expect(legacy.status).toBe(403);
    expect(legacy.body.error.code).toBe("AI_1311");
  });

  it("이미 만든 리포트·제안을 보는 요청은 새 데이터를 보내지 않으므로 동의를 묻지 않는다", async () => {
    // When
    // 1.13.0 앱, 아직 답하지 않은 사용자
    const responses = await Promise.all(
      ["/v1/ai/reports?type=WEEKLY", "/v1/ai/suggestions"].map((path) =>
        request(testContext.app.getHttpServer())
          .get(path)
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("X-App-Version", "1.13.0"),
      ),
    );

    // Then
    // 프리미엄 여부 등 다른 이유로 거절될 수는 있어도 동의 때문에 막지 않는다
    for (const response of responses) {
      expect(response.body.error?.code).not.toBe("AI_1311");
    }
  });

  it("출시 앱(1.13·1.14)이 이전 안내 버전으로 동의해도 다시 묻지 않고 그 버전의 업체(Gemini)로만 처리한다", async () => {
    // Given
    const answered = await answerConsent(true, "2026-10-26").expect(200);

    // When
    const response = await parseTodo("1.14.2");

    // Then
    expect(answered.body.data).toMatchObject({
      aiDataSharingDecision: "AGREED",
      aiDataSharingConsentVersion: "2026-10-26",
    });
    expect(response.status).toBe(200);
    expect(fakeAiGenerator.getLastRequest()?.agreedConsentVersion).toBe("2026-10-26");
  });

  it("새 안내에 동의하면 그 버전으로 생성기에 넘긴다", async () => {
    // Given
    await answerConsent(true).expect(200);

    // When
    await parseTodo("1.15.0").expect(200);

    // Then
    expect(fakeAiGenerator.getLastRequest()?.agreedConsentVersion).toBe(
      AI_DATA_SHARING_CONSENT.VERSION,
    );
  });

  it("지원하지 않는 안내 버전으로 답하면 400으로 거부한다", async () => {
    // When
    const response = await request(testContext.app.getHttpServer())
      .patch("/v1/auth/consent/ai-data-sharing")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ agreed: true, version: "2020-01-01" });

    // Then
    expect(response.status).toBe(400);
  });
});
