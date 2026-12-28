import { ErrorCode } from "@aido/api/errors";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createAiGenerationError } from "#test/doubles/ai-assistance/fake-ai.generator";
import {
  createAiAssistanceFixture,
  pauseAiResponse,
  useReportActivity,
  useReportResponse,
} from "#test/fixtures/ai-assistance/ai-assistance-scenario.fixture";
import { createAiReportFixture } from "#test/fixtures/ai-assistance/ai-report.fixture";
import { createReportAiResponse } from "#test/fixtures/ai-assistance/ai-response.fixture";

import type { CreateFirstReportCommand } from "./create-first-report.use-case.js";

type Fixture = ReturnType<typeof createAiAssistanceFixture>;

function createFirstReportCommand(
  fixture: Fixture,
  overrides: Partial<CreateFirstReportCommand> = {},
): CreateFirstReportCommand {
  return {
    userId: fixture.userId,
    timezone: "Asia/Seoul",
    requestedLocale: "ko",
    appVersion: "2.0.0",
    ...overrides,
  };
}

function createFreeFixture(): Fixture {
  const fixture = createAiAssistanceFixture();
  fixture.access.subscriptionStatus = "FREE";
  return fixture;
}

async function hasChanceLeft(fixture: Fixture): Promise<boolean> {
  const owner = UserId.reconstitute(fixture.userId);
  return (await fixture.reportRepository.findEarliest(owner)) == null;
}

describe("CreateFirstReportUseCase", () => {
  it.each(["FREE", "ACTIVE"])(
    "구독이 %s인 사용자도 지난주 기록으로 첫 리포트를 받는다",
    async (subscriptionStatus) => {
      // Given
      const f = useReportResponse(createAiAssistanceFixture());
      f.access.subscriptionStatus = subscriptionStatus;

      // When
      const { report } = await f.createFirstReport.execute(createFirstReportCommand(f));

      // Then
      expect(report.toPrimitives()).toMatchObject({
        type: "WEEKLY",
        year: 2026,
        period: 11,
        contentSource: "AI",
        aiSummary: createReportAiResponse().insight,
        stats: { totalTodos: 4, completedTodos: 3 },
      });
      expect(f.reportRepository.saved).toHaveLength(1);
    },
  );

  it("사용자가 앱에서 기다리는 요청으로 AI를 부른다", async () => {
    // Given
    const f = useReportResponse(createFreeFixture());

    // When
    await f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    expect(f.generator.getLastRequest()?.taskClass).toBe("interactive");
  });

  it("다시 누르면 AI를 부르지 않고 처음 만든 리포트를 받는다", async () => {
    // Given
    const f = useReportResponse(createFreeFixture());
    const first = await f.createFirstReport.execute(createFirstReportCommand(f));

    // When
    const again = await f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    expect(again.report.id.value).toBe(first.report.id.value);
    expect(f.generator.getCallCount()).toBe(1);
    expect(f.reportRepository.saved).toHaveLength(1);
  });

  it("이미 리포트가 여럿인 프리미엄 사용자는 가장 이른 리포트를 받는다", async () => {
    // Given
    const f = useReportResponse(createAiAssistanceFixture());
    const earliest = Temporal.Instant.from("2026-02-02T00:00:00Z");
    f.reportRepository.seed(
      createAiReportFixture({
        id: 5,
        userId: f.userId,
        period: 9,
        generatedAt: earliest.add({ hours: 24 }),
      }),
    );
    f.reportRepository.seed(
      createAiReportFixture({
        id: 6,
        userId: f.userId,
        type: "MONTHLY",
        period: 1,
        generatedAt: earliest,
      }),
    );

    // When
    const { report } = await f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    expect(report.id.value).toBe(6);
    expect(f.generator.getCallCount()).toBe(0);
  });

  it.each([
    { kind: "UNAVAILABLE" as const, errorCode: ErrorCode.AI_1301 },
    { kind: "TIMEOUT" as const, errorCode: ErrorCode.AI_1301 },
    { kind: "INVALID_OUTPUT" as const, errorCode: ErrorCode.AI_1302 },
    { kind: "RATE_LIMITED" as const, errorCode: ErrorCode.AI_1310 },
    { kind: "USER_SPEND_LIMITED" as const, errorCode: ErrorCode.AI_1310 },
  ])(
    "AI가 [$kind]로 실패하면 [$errorCode]이고 기회가 남아 다시 누르면 만들어진다",
    async ({ kind, errorCode }) => {
      // Given
      const f = useReportActivity(createFreeFixture());
      f.generator.setInvalidResponse(createAiGenerationError(kind));

      // When
      const failed = f.createFirstReport.execute(createFirstReportCommand(f));

      // Then
      await expect(failed).rejects.toMatchObject({ errorCode, details: { charged: false } });
      expect(await hasChanceLeft(f)).toBe(true);

      // When
      f.generator.clear().setRawResponse(createReportAiResponse());
      const { report } = await f.createFirstReport.execute(createFirstReportCommand(f));

      // Then
      expect(report.toPrimitives().contentSource).toBe("AI");
    },
  );

  it("AI가 쓴 글에 쓸 문장이 없으면 통계 글로 채우지 않고 기회를 남긴다", async () => {
    // Given
    const f = useReportActivity(createFreeFixture());
    f.generator.setRawResponse({ insightKey: null, insight: " ", tips: [] });

    // When
    const failed = f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    await expect(failed).rejects.toMatchObject({ errorCode: ErrorCode.AI_1302 });
    expect(await hasChanceLeft(f)).toBe(true);
  });

  it("지난주에 할 일이 없으면 AI_1319이고 기회가 남는다", async () => {
    // Given
    const f = createFreeFixture();

    // When
    const rejected = f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    await expect(rejected).rejects.toMatchObject({ errorCode: ErrorCode.AI_1319 });
    expect(f.generator.getCallCount()).toBe(0);
    expect(await hasChanceLeft(f)).toBe(true);
  });

  it("만드는 사이에 AI 동의를 거두면 기록을 보내지 않고 AI_1311이며 기회가 남는다", async () => {
    // Given
    const f = useReportActivity(createFreeFixture());
    f.aiDataSharingConsent.decision = "DECLINED";

    // When
    const rejected = f.createFirstReport.execute(createFirstReportCommand(f));

    // Then
    await expect(rejected).rejects.toMatchObject({ errorCode: ErrorCode.AI_1311 });
    expect(f.generator.getCallCount()).toBe(0);
    expect(await hasChanceLeft(f)).toBe(true);
  });

  it.each([undefined, "1.19.0"])(
    "앱 버전이 %s이면 지금과 같은 AI_1308이고 만들지 않는다",
    async (appVersion) => {
      // Given
      const f = useReportResponse(createFreeFixture());

      // When
      const rejected = f.createFirstReport.execute(createFirstReportCommand(f, { appVersion }));

      // Then
      await expect(rejected).rejects.toMatchObject({ errorCode: ErrorCode.AI_1308 });
      expect(f.generator.getCallCount()).toBe(0);
      expect(await hasChanceLeft(f)).toBe(true);
    },
  );

  it("AI 응답을 기다리는 사이 계정이 지워지면 저장하지 않는다", async () => {
    // Given
    const f = useReportResponse(createFreeFixture());
    const gate = pauseAiResponse(f.generator);
    const pending = f.createFirstReport.execute(createFirstReportCommand(f));
    await gate.entered;

    // When
    f.access.exists = false;
    gate.release();

    // Then
    await expect(pending).rejects.toMatchObject({ errorCode: ErrorCode.USER_0601 });
    expect(f.reportRepository.saved).toEqual([]);
  });

  it("시간대와 언어를 보내지 않으면 저장된 설정의 지난주와 언어로 만든다", async () => {
    // Given
    // 서울은 3월 16일 월요일 00:30, 저장된 LA는 아직 15일 일요일이다
    const f = useReportResponse(
      createAiAssistanceFixture({ now: Temporal.Instant.from("2026-03-15T15:30:00Z") }),
      "en",
    );
    f.localePreferenceReader.preferences.set(f.userId, {
      timezone: "America/Los_Angeles",
      locale: "en",
    });

    // When
    const { report, localToday } = await f.createFirstReport.execute(
      createFirstReportCommand(f, { timezone: undefined, requestedLocale: null }),
    );

    // Then
    expect(report.toPrimitives()).toMatchObject({ period: 10, locale: "en" });
    expect(localToday.toString()).toBe("2026-03-15");
  });
});
