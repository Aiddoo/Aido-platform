import { notificationInboxResponseSchema } from "@aido/api/contracts/notification/v1";
import { voiceNoteDigestResponseSchema } from "@aido/api/contracts/voice/v1";
import { ErrorCode } from "@aido/api/errors";
import { PLAN_CATALOG } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";
import request from "supertest";

import { AiGeneratorPort } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import { VoiceDigestRateLimits } from "#api/modules/voice/voice-digests/presentation/http/voice-digests.rate-limits";
import { quotaCharge, user } from "#api/platform/database/schema/index";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { digestDraft } from "#test/fixtures/voice/voice-plan.fixture";

const { maxCharacters } = PLAN_CATALOG.VOICE_NOTE.perUse;
// 연결이 끊긴 뒤의 정리는 응답으로 알 수 없어 저장된 상태를 기다린다
const SETTLE_WAIT = { timeout: 5000 };

describe("녹음 정리 E2E", () => {
  let testContext: E2eTestContext;
  let aiGenerator: FakeAiGenerator;
  let keySequence = 0;

  beforeAll(async () => {
    aiGenerator = new FakeAiGenerator();
    testContext = await createE2eApp({
      customizeBuilder: (builder) =>
        builder.overrideProvider(AiGeneratorPort).useValue(aiGenerator),
      additionalResetters: [() => aiGenerator.clear()],
    });
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  function nextKey() {
    keySequence += 1;
    return `e2e-key-${keySequence}`;
  }

  function post(path: string, accessToken: string, body: object, key: string | null = nextKey()) {
    const pending = request(testContext.app.getHttpServer())
      .post(path)
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-Timezone", "Asia/Seoul")
      .set("Accept-Language", "ko");
    return (key == null ? pending : pending.set("Idempotency-Key", key)).send(body);
  }

  function digestBody(text = "회의를 했습니다. 회의록은 제가 보냅니다.") {
    return {
      text,
      durationSeconds: 60,
      segments: [
        { startMs: 0, text: "회의를 했습니다.", isBookmarked: false },
        { startMs: 4200, text: "회의록은 제가 보냅니다.", isBookmarked: true },
      ],
    };
  }

  async function createUser(email: string, values: Partial<typeof user.$inferInsert> = {}) {
    const created = await testContext.helpers.createVerifiedUser(email, "Test1234!");
    if (Object.keys(values).length > 0) {
      await testContext.testDatabase
        .getClient()
        .update(user)
        .set(values)
        .where(eq(user.id, created.userId));
    }
    return created;
  }

  it("요약·핵심 내용·계획을 공유 응답 스키마로 주고 시각은 앱이 보낸 값이다", async () => {
    // Given
    const { accessToken } = await createUser("voice-digest@test.com");
    aiGenerator.setRawResponse(digestDraft());

    // When
    const response = await post("/v1/voice-notes/digest", accessToken, digestBody()).expect(200);

    // Then
    const parsed = voiceNoteDigestResponseSchema.parse(response.body.data);
    expect(response.body.data).not.toHaveProperty("meta");
    expect(parsed.keyPoints[0]?.startMs).toBe(4200);
    expect(parsed.featureQuota).toMatchObject({
      feature: "VOICE_NOTE",
      used: 1,
      limit: PLAN_CATALOG.VOICE_NOTE.free,
    });
    expect(parsed.charged).toBe(true);
  });

  async function readInbox(accessToken: string, appVersion: string) {
    const response = await request(testContext.app.getHttpServer())
      .get("/v1/notifications/inbox")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("X-App-Version", appVersion)
      .expect(200);
    return notificationInboxResponseSchema.parse(response.body.data);
  }

  /** 앱이 정리를 기다리다 화면을 닫은 것처럼 AI가 답하기 전에 연결을 끊고 차감이 끝날 때까지 기다린다. */
  async function digestThenLeave(accessToken: string, userId: string, body: object, key: string) {
    aiGenerator.setRawResponse(digestDraft()).setDelay(500);
    const pending = post("/v1/voice-notes/digest", accessToken, body, key);
    pending.end(() => {});
    await vi.waitFor(() => expect(aiGenerator.getCallCount()).toBe(1), SETTLE_WAIT);
    pending.abort();
    return vi.waitFor(async () => {
      const [charge] = await testContext.testDatabase
        .getClient()
        .select({ status: quotaCharge.status })
        .from(quotaCharge)
        .where(eq(quotaCharge.userId, userId));
      expect(["COMMITTED", "REFUNDED"]).toContain(charge?.status);
      return charge?.status;
    }, SETTLE_WAIT);
  }

  it("알림을 부탁하고 떠나면 끝까지 정리해 알리고, 같은 키로 돌아오면 다시 차감하지 않고 결과를 준다", async () => {
    // Given
    const { accessToken, userId } = await createUser("voice-leave-notify@test.com");
    const key = nextKey();
    const body = { ...digestBody(), notifyWhenDone: { noteId: "note-e2e" } };

    // When
    const status = await digestThenLeave(accessToken, userId, body, key);
    const inbox = await vi.waitFor(async () => {
      const read = await readInbox(accessToken, "2.0.0");
      expect(read.unreadCount).toBe(1);
      return read;
    }, SETTLE_WAIT);
    const returned = await post("/v1/voice-notes/digest", accessToken, body, key).expect(200);

    // Then
    expect(status).toBe("COMMITTED");
    expect(inbox.notifications).toEqual([
      expect.objectContaining({
        type: "VOICE_NOTE_DIGEST_READY",
        navigation: { kind: "VOICE_NOTE", noteId: "note-e2e" },
      }),
    ]);
    expect(JSON.stringify(inbox)).not.toContain("회의록");
    const parsed = voiceNoteDigestResponseSchema.parse(returned.body.data);
    expect(parsed).toMatchObject({ charged: true, featureQuota: { used: 1 } });
    expect(aiGenerator.getCallCount()).toBe(1);
    expect((await readInbox(accessToken, "2.0.0")).unreadCount).toBe(1);
    expect(await readInbox(accessToken, "1.19.0")).toMatchObject({
      notifications: [],
      unreadCount: 0,
    });
  });

  it("알림을 부탁하지 않고 떠나면 환불하고 알리지 않는다", async () => {
    // Given
    const { accessToken, userId } = await createUser("voice-leave@test.com");

    // When
    const status = await digestThenLeave(accessToken, userId, digestBody(), nextKey());

    // Then
    expect(status).toBe("REFUNDED");
    expect((await readInbox(accessToken, "2.0.0")).notifications).toEqual([]);
  });

  it("기기 시계가 앞서 말한 시각이 서버보다 늦어도 400이 아니라 정리해 준다", async () => {
    // Given
    const { accessToken } = await createUser("voice-clock@test.com");
    aiGenerator.setRawResponse(digestDraft());
    const spokenAt = Temporal.Now.instant().add({ minutes: 10 }).toString();

    // When
    const response = await post("/v1/voice-notes/digest", accessToken, {
      ...digestBody(),
      spokenAt,
    });

    // Then
    expect(response.status).toBe(200);
  });

  it.each([
    { tier: "FREE", values: {}, limit: PLAN_CATALOG.VOICE_NOTE.free },
    {
      tier: "PREMIUM",
      values: { subscriptionStatus: "ACTIVE" },
      limit: PLAN_CATALOG.VOICE_NOTE.fairUse.premium,
    },
    {
      tier: "ADMIN",
      values: { role: "ADMIN" },
      limit: PLAN_CATALOG.VOICE_NOTE.fairUse.premium,
    },
  ] as const)(
    "[$tier]은 할 일 없는 정리도 1회를 쓰고 같은 키의 재요청은 같은 결과에 한 번만 센다",
    async ({ tier, values, limit }) => {
      // Given
      const { accessToken } = await createUser(
        `voice-summary-${tier.toLowerCase()}@test.com`,
        values,
      );
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));
      const key = nextKey();

      // When
      const first = await post("/v1/voice-notes/digest", accessToken, digestBody(), key).expect(
        200,
      );
      const second = await post("/v1/voice-notes/digest", accessToken, digestBody(), key).expect(
        200,
      );

      // Then
      const parsedFirst = voiceNoteDigestResponseSchema.parse(first.body.data);
      const parsedSecond = voiceNoteDigestResponseSchema.parse(second.body.data);
      expect(second.body.data).not.toHaveProperty("meta");
      expect(parsedFirst.plan.actions).toEqual([]);
      expect([parsedFirst.charged, parsedSecond.charged]).toEqual([true, true]);
      expect(parsedSecond.summary).toBe(parsedFirst.summary);
      expect(parsedFirst.featureQuota).toMatchObject({ limit, used: 1 });
      expect(parsedSecond.featureQuota).toMatchObject({ limit, used: 1 });
      expect(aiGenerator.getCallCount()).toBe(1);
    },
  );

  it("돌려줄 내용이 전혀 없으면 422 AI_1302에 charged:false를 싣고 차감하지 않는다", async () => {
    // Given
    const { accessToken } = await createUser("voice-empty@test.com");
    aiGenerator.setRawResponse(digestDraft({ title: "", summary: "", keyPoints: [], todos: [] }));

    // When
    const response = await post("/v1/voice-notes/digest", accessToken, digestBody()).expect(422);
    const entitlements = await request(testContext.app.getHttpServer())
      .get("/v1/entitlements")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    // Then
    expect(response.body.error.code).toBe(ErrorCode.AI_1302);
    expect(response.body.error.details).toEqual({ charged: false });
    expect(entitlements.body.data.features.VOICE_NOTE.used).toBe(0);
  });

  it.each([
    { tier: "FREE", values: {}, maxLength: maxCharacters.free },
    {
      tier: "PREMIUM",
      values: { subscriptionStatus: "ACTIVE" },
      maxLength: maxCharacters.premium,
    },
    { tier: "ADMIN", values: { role: "ADMIN" }, maxLength: maxCharacters.premium },
  ] as const)(
    "[$tier]은 [$maxLength]자를 넘으면 422 AI_1312다",
    async ({ tier, values, maxLength }) => {
      // Given
      const { accessToken } = await createUser(
        `voice-limit-${tier.toLowerCase()}@test.com`,
        values,
      );
      const body = { text: "a".repeat(maxLength + 1), durationSeconds: 60, segments: [] };

      // When
      const response = await post("/v1/voice-notes/digest", accessToken, body).expect(422);

      // Then
      expect(response.body.error.code).toBe(ErrorCode.AI_1312);
      expect(response.body.error.details).toMatchObject({
        charged: false,
        characterCount: maxLength + 1,
        maxCharacters: maxLength,
      });
      expect(aiGenerator.getCallCount()).toBe(0);
    },
  );

  it("무료 월 한도를 다 쓰면 429 AI_1313에 현재 한도를 싣는다", async () => {
    // Given
    const { accessToken } = await createUser("voice-quota@test.com");
    for (let index = 0; index < PLAN_CATALOG.VOICE_NOTE.free; index += 1) {
      aiGenerator.setRawResponse(digestDraft());
      await post("/v1/voice-notes/digest", accessToken, digestBody()).expect(200);
    }

    // When
    const response = await post("/v1/voice-notes/digest", accessToken, digestBody()).expect(429);

    // Then
    expect(response.body.error.code).toBe(ErrorCode.AI_1313);
    expect(response.body.error.details).toMatchObject({
      charged: false,
      featureQuota: { used: PLAN_CATALOG.VOICE_NOTE.free, remaining: 0 },
    });
  });

  it("256KB를 넘는 본문은 413이고 기본 한도 100KB를 넘는 본문은 받는다", async () => {
    // Given
    const { accessToken } = await createUser("voice-body@test.com", {
      subscriptionStatus: "ACTIVE",
    });
    aiGenerator.setRawResponse(digestDraft());
    const within = { text: "가".repeat(39_000), durationSeconds: 60, segments: [] };
    const tooLarge = { text: "a".repeat(257 * 1024), durationSeconds: 60, segments: [] };

    // When
    const accepted = await post("/v1/voice-notes/digest", accessToken, within);
    const rejected = await post("/v1/voice-notes/digest", accessToken, tooLarge);

    // Then
    expect(accepted.status).toBe(200);
    expect(rejected.status).toBe(413);
    expect(rejected.body.error.code).toBe(ErrorCode.SYS_0002);
    expect(aiGenerator.getCallCount()).toBe(1);
  });
});

describe("녹음 정리 요청 제한 E2E (실제 throttler, 직렬 실행)", () => {
  let testContext: E2eTestContext;
  let aiGenerator: FakeAiGenerator;

  beforeAll(async () => {
    aiGenerator = new FakeAiGenerator();
    testContext = await createE2eApp({
      withRealThrottler: true,
      customizeBuilder: (builder) =>
        builder.overrideProvider(AiGeneratorPort).useValue(aiGenerator),
    });
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  it("분당 한도를 넘으면 429이고 하루 한도는 녹음 정리에만 센다", async () => {
    // Given
    const { accessToken } = await testContext.helpers.createVerifiedUser(
      "voice-throttle@test.com",
      "Test1234!",
    );
    const digest = (index: number) =>
      request(testContext.app.getHttpServer())
        .post("/v1/voice-notes/digest")
        .set("Authorization", `Bearer ${accessToken}`)
        .set("Idempotency-Key", `throttle-${index}`)
        .send({ text: "x".repeat(maxCharacters.free + 1), durationSeconds: 1, segments: [] });
    const allowed = [];
    for (let index = 0; index < VoiceDigestRateLimits.digest.limitPerMinute; index += 1) {
      allowed.push(await digest(index));
    }

    // When
    const throttled = await digest(99);
    const quick = await request(testContext.app.getHttpServer())
      .post("/v1/quick-plans")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ text: "", source: "TEXT" });

    // Then
    expect(allowed.map((response) => response.status)).toEqual(allowed.map(() => 422));
    expect(allowed[0]?.headers["x-ratelimit-limit-daily"]).toBe(
      String(VoiceDigestRateLimits.digest.limitPerDay),
    );
    expect(throttled.status).toBe(429);
    expect(quick.headers["x-ratelimit-limit-daily"]).toBeUndefined();
  });
});
