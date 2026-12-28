import { ErrorCode } from "@aido/api/errors";

import type { AiReport } from "#api/modules/ai-assistance/ai-reports/domain/ai-report.aggregate";
import { InMemoryAiReportRepository } from "#test/doubles/ai-assistance/in-memory-ai-report.repository";
import { StubAiTodoStatsReader } from "#test/doubles/ai-assistance/stub-ai-generation-ports";
import { StubUserLocalePreferenceReader } from "#test/doubles/ai-assistance/stub-ai-parsing-readers";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { createAiReportFixture } from "#test/fixtures/ai-assistance/ai-report.fixture";

import { GetReportStatusUseCase } from "./get-report-status.use-case.js";

const USER_ID = "clz7x5p8k0001qz0z8z8z8z8z";

function setup(
  at: string,
  options: {
    readonly entitled?: boolean;
    readonly reports?: readonly AiReport[];
    readonly hasLastWeekTodo?: boolean;
  } = {},
) {
  const aiReportRepository = new InMemoryAiReportRepository(
    options.reports ?? [createAiReportFixture({ userId: USER_ID, type: "WEEKLY" })],
  );
  const todoStatsReader = new StubAiTodoStatsReader();
  if (options.hasLastWeekTodo) {
    todoStatsReader.inputs = {
      ...todoStatsReader.inputs,
      dailyTotalGroups: [{ startDate: new Date("2026-03-02T00:00:00Z"), _count: { id: 1 } }],
    };
  }
  const localePreferenceReader = new StubUserLocalePreferenceReader();
  const useCase = new GetReportStatusUseCase({
    aiReportRepository,
    todoStatsReader,
    entitlementReader: { can: async () => options.entitled ?? true },
    localePreferenceReader,
    clock: new FixedClock(Temporal.Instant.from(at)),
  });
  return { useCase, localePreferenceReader, todoStatsReader };
}

describe("GetReportStatusUseCase", () => {
  it.each([undefined, "1.19.0"])(
    "앱 버전이 %s인 무료 사용자는 지금처럼 AI_1308이다",
    async (appVersion) => {
      // Given
      const { useCase } = setup("2026-03-08T14:00:00Z", { entitled: false });

      // When
      const status = useCase.execute({ userId: USER_ID, timezone: "Asia/Seoul", appVersion });

      // Then
      await expect(status).rejects.toMatchObject({ errorCode: ErrorCode.AI_1308 });
    },
  );

  it.each([
    { hasLastWeekTodo: true, state: "AVAILABLE" },
    { hasLastWeekTodo: false, state: "NO_ACTIVITY" },
  ])(
    "리포트가 없는 무료 사용자는 지난주 할 일이 있을 때만 첫 리포트를 만들 수 있다($state)",
    async ({ hasLastWeekTodo, state }) => {
      // Given
      const { useCase } = setup("2026-03-08T14:00:00Z", {
        entitled: false,
        reports: [],
        hasLastWeekTodo,
      });

      // When
      const status = await useCase.execute({
        userId: USER_ID,
        timezone: "Asia/Seoul",
        appVersion: "2.0.0",
      });

      // Then
      expect(status.firstReport).toEqual({ state, reportId: null });
    },
  );

  it.each([
    { label: "서울 일요일 23:59", at: "2026-03-08T14:59:00Z", start: "2026-02-22T15:00:00.000Z" },
    { label: "서울 월요일 00:00", at: "2026-03-08T15:00:00Z", start: "2026-03-01T15:00:00.000Z" },
  ])("[$label]에는 그 순간의 지난주에 할 일이 있는지 본다", async ({ at, start }) => {
    // Given
    const { useCase, todoStatsReader } = setup(at, { entitled: false, reports: [] });

    // When
    await useCase.execute({ userId: USER_ID, timezone: "Asia/Seoul", appVersion: "2.0.0" });

    // Then
    const startDate = new Date(start);
    expect(todoStatsReader.activityChecks).toEqual([
      {
        userId: USER_ID,
        startDate,
        endDate: new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000),
        timezone: "Asia/Seoul",
      },
    ]);
  });

  it("리포트가 이미 있으면 지난주 할 일을 읽지 않는다", async () => {
    // Given
    const { useCase, todoStatsReader } = setup("2026-03-08T14:00:00Z", { entitled: false });

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: "Asia/Seoul",
      appVersion: "2.0.0",
    });

    // Then
    expect(status.firstReport.state).toBe("USED");
    expect(todoStatsReader.activityChecks).toEqual([]);
  });

  it("구독이 끝난 사용자는 최신 리포트 대신 가장 이른 리포트만 안내받는다", async () => {
    // Given
    const { useCase } = setup("2026-03-08T14:00:00Z", {
      entitled: false,
      reports: [
        createAiReportFixture({ id: 3, userId: USER_ID, period: 9 }),
        createAiReportFixture({ id: 4, userId: USER_ID, period: 10 }),
      ],
    });

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: "Asia/Seoul",
      appVersion: "2.0.0",
    });

    // Then
    expect(status.latestWeekly).toBeNull();
    expect(status.latestMonthly).toBeNull();
    expect(status.firstReport.state).toBe("USED");
    expect(status.firstReport.reportId?.value).toBe(3);
  });

  it("남은 날은 시간이 아니라 사용자 달력 날짜로 센다", async () => {
    // Given
    // 일요일 23:00 KST
    const { useCase } = setup("2026-03-08T14:00:00Z");

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: "Asia/Seoul",
      appVersion: "2.0.0",
    });

    // Then
    expect(status.daysUntilWeekly).toBe(1);
    expect(status.latestWeekly?.id.value).toBe(1);
    expect(status.latestMonthly).toBeNull();
  });

  it("LA 일요일 저녁에는 LA 월요일 11:30을 다음 주간 리포트로 안내한다", async () => {
    // Given
    // LA 2026-10-25(일) 18:00, 서울은 이미 월요일 10:00
    const { useCase } = setup("2026-10-26T01:00:00Z");

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: "America/Los_Angeles",
      appVersion: "2.0.0",
    });

    // Then
    expect(status.nextWeeklyAt.toString()).toBe("2026-10-26T18:30:00Z");
    expect(status.daysUntilWeekly).toBe(1);
    expect(status.nextMonthlyAt.toString()).toBe("2026-11-01T19:30:00Z");
    expect(status.daysUntilMonthly).toBe(7);
  });

  it("서머타임이 끝난 뒤의 월요일 11:30은 PST 오프셋으로 계산한다", async () => {
    // Given
    // LA 2026-11-01(일) 12:00 PST
    const { useCase } = setup("2026-11-01T20:00:00Z");

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: "America/Los_Angeles",
      appVersion: "2.0.0",
    });

    // Then
    expect(status.nextWeeklyAt.toString()).toBe("2026-11-02T19:30:00Z");
    expect(status.nextMonthlyAt.toString()).toBe("2026-12-01T19:30:00Z");
  });

  it("X-Timezone이 없으면 저장된 사용자 시간대를 쓴다", async () => {
    // Given
    // 서울 2026-10-26(월) 07:00
    const { useCase, localePreferenceReader } = setup("2026-10-25T22:00:00Z");
    localePreferenceReader.preferences.set(USER_ID, { timezone: "Asia/Seoul", locale: "ko" });

    // When
    const status = await useCase.execute({
      userId: USER_ID,
      timezone: undefined,
      appVersion: "2.0.0",
    });

    // Then
    expect(status.nextWeeklyAt.toString()).toBe("2026-10-26T02:30:00Z");
    expect(status.daysUntilWeekly).toBe(0);
  });
});
