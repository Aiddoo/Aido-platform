import { SUPPORTED_LOCALES } from "@aido/api/vocabulary";
import { assert } from "vitest";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createAiGenerationError } from "#test/doubles/ai-assistance/fake-ai.generator";
import {
  AI_ASSISTANCE_TODAY,
  createAiAssistanceFixture,
  createAnalysisTodo,
  analyzeQueuedSuggestions,
  createAnalyzeCommand,
  createSuggestionPick,
  pauseAiResponse,
  seedPendingSuggestion,
  usePickResponse,
} from "#test/fixtures/ai-assistance/ai-assistance-scenario.fixture";
import { createSuggestionAnalysisRunFixture } from "#test/fixtures/ai-assistance/suggestion-analysis-run.fixture";

import { Suggestion } from "../../domain/suggestion.aggregate.js";
import { SuggestionLockKeys } from "../suggestions.lock-keys.js";
import { SuggestionLogEvent } from "../suggestions.log-events.js";
import type { AnalyzeAndCreateSuggestionsCommand } from "./analyze-and-create-suggestions.use-case.js";

type Fixture = ReturnType<typeof createAiAssistanceFixture>;

const RUN_LOCK_KEY = SuggestionLockKeys.analysisRun(UserId.reconstitute("ai-fixture-user"));

async function analyze(f: Fixture, overrides: Partial<AnalyzeAndCreateSuggestionsCommand> = {}) {
  const result = await analyzeQueuedSuggestions(f, overrides);
  assert.exists(result);
  return result;
}

async function seedQueuedRun(f: Fixture) {
  await f.runs.save(
    createSuggestionAnalysisRunFixture({
      userId: f.userId,
      localDate: AI_ASSISTANCE_TODAY,
      queuedAt: Temporal.Instant.from("2026-03-22T11:59:00Z"),
    }),
  );
}

async function findRun(f: Fixture) {
  return (await f.runs.findByUserId(UserId.reconstitute(f.userId)))?.toPrimitives();
}

// 고정 기록: "책 읽기 10분"(독서, 카테고리 7)을 2026-03-02·09·16(월) 세 번 완료
describe("AnalyzeAndCreateSuggestionsUseCase", () => {
  it.each(["USER", "ADMIN"])(
    "활성 %s의 실제 근거 제안은 pending을 교체하고 응답 이력을 유지한다",
    async (role) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      f.access.role = role;
      if (role === "ADMIN") {
        f.access.subscriptionStatus = "FREE";
      }
      seedPendingSuggestion(f);
      seedPendingSuggestion(f, 2);
      seedPendingSuggestion(f, 3);
      const respondedSuggestion = f.repository.primitivesOf(2);
      const expiredSuggestion = f.repository.primitivesOf(3);
      assert.exists(respondedSuggestion);
      assert.exists(expiredSuggestion);
      f.repository.seed(Suggestion.reconstitute({ ...respondedSuggestion, status: "ACCEPTED" }));
      f.repository.seed(
        Suggestion.reconstitute({
          ...expiredSuggestion,
          expiresAt: Temporal.Instant.from("2026-03-01T00:00:00Z"),
        }),
      );
      // When
      const { createdSuggestionCount: count } = await analyze(f);
      // Then
      expect(count).toBe(1);
      expect(f.repository.created[0]).toMatchObject({
        title: "책 읽기 10분",
        suggestedCategoryId: 7,
        scheduledTime: null,
        expiresAt: Temporal.Instant.from("2026-04-05T12:00:00Z"),
      });
      expect(f.repository.primitivesOf(1) != null).toBe(false);
      expect(f.repository.primitivesOf(2)?.status).toBe("ACCEPTED");
      expect(f.repository.primitivesOf(3) != null).toBe(false);
      expect(f.generator.getCallCount()).toBe(1);
      expect(f.access.reads).toEqual([
        { inUnitOfWork: false, eligible: true },
        { inUnitOfWork: true, eligible: true },
      ]);
      expect(f.access.locks).toEqual([true]);
    },
  );

  it("모델은 후보 id·요일만 고르고 제목·근거·신뢰도와 근거 수치는 서버가 실제 기록으로 정한다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture(), [
      createSuggestionPick({ daysOfWeek: ["MON", "SUN"], useRecordedTime: true }),
    ]);
    // When
    const { createdSuggestionCount: count } = await analyze(f);
    // Then
    expect(count).toBe(1);
    expect(f.repository.created[0]).toMatchObject({
      title: "책 읽기 10분",
      daysOfWeek: ["MON"],
      scheduledTime: null,
      confidence: 0.95,
      reason:
        "최근 '책 읽기 10분' 활동을 3번 기록하고 3번 완료했어요. 월요일에 반복으로 등록해두면 매번 다시 입력하지 않아도 돼요.",
      matchedTodos: ["책 읽기 10분", "책 읽기 10분", "책 읽기 10분"],
      suggestedCategoryId: 7,
      evidence: { recordedCount: 3, completedCount: 3, periodDays: 14 },
    });
    expect(f.generator.getLastRequest()).toMatchObject({
      task: "suggestion",
      taskClass: "background",
      userId: UserId.reconstitute(f.userId),
      promptVersion: "suggestion@4",
    });
  });

  it("AI 데이터 처리를 거부한 사용자는 기록을 AI로 보내지 않고 기존 제안도 바꾸지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    f.aiDataSharingConsent.decision = "DECLINED";
    seedPendingSuggestion(f);
    // When
    const { outcome } = await analyze(f);
    // Then
    expect(outcome).toBe("CONSENT_MISSING");
    expect(f.generator.getCallCount()).toBe(0);
    expect(f.repository.writes).toEqual([]);
    expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
  });

  it("1.13.0 이상 앱을 쓰는 사용자는 동의해야 반복 제안을 분석한다", async () => {
    // Given
    const undecided = usePickResponse(createAiAssistanceFixture());
    undecided.clientAppVersion.latestAppVersion = "1.13.0";
    const agreed = usePickResponse(createAiAssistanceFixture());
    agreed.clientAppVersion.latestAppVersion = "1.13.0";
    agreed.aiDataSharingConsent.decision = "AGREED";
    // When
    const skipped = await analyze(undecided);
    await analyzeQueuedSuggestions(agreed);
    // Then
    expect(skipped.outcome).toBe("CONSENT_MISSING");
    expect(undecided.generator.getCallCount()).toBe(0);
    expect(agreed.generator.getCallCount()).toBe(1);
  });

  it("기록이 없으면 기존 pending을 보존하고 AI와 쓰기를 모두 생략한다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.activityReader.todos = [];
    seedPendingSuggestion(f);
    // When
    const { outcome } = await analyze(f);
    // Then
    expect(outcome).toBe("NO_RECENT_TODOS");
    expect(f.generator.getCallCount()).toBe(0);
    expect(f.repository.writes).toEqual([]);
    expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
  });

  it.each(["FREE", "EXPIRED", "deleted"])(
    "요청 뒤 실행 직전 %s 계정이 되면 AI와 기존 제안 변경 없이 NOT_PREMIUM으로 끝낸다",
    async (state) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      await seedQueuedRun(f);
      seedPendingSuggestion(f);
      if (state === "deleted") {
        f.access.deletedAt = new Date();
        f.access.status = "SUSPENDED";
      } else {
        f.access.subscriptionStatus = state;
      }
      // When
      const { outcome } = await analyze(f);
      // Then
      expect(outcome).toBe("NOT_PREMIUM");
      expect(await findRun(f)).toMatchObject({ status: "FINISHED", outcome: "NOT_PREMIUM" });
      expect(f.generator.getCallCount()).toBe(0);
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1) != null).toBe(true);
    },
  );

  it.each(["FREE", "deleted", "missing"])(
    "AI 응답 대기 중 %s로 바뀌면 저장 gate가 기존 pending을 지킨다",
    async (state) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      seedPendingSuggestion(f);
      const gate = pauseAiResponse(f.generator);
      const pending = analyzeQueuedSuggestions(f);
      // When
      try {
        await gate.entered;
        if (state === "FREE") {
          f.access.subscriptionStatus = "FREE";
        } else if (state === "missing") {
          f.access.exists = false;
        } else {
          f.access.deletedAt = new Date();
          f.access.status = "SUSPENDED";
        }
      } finally {
        gate.release();
      }
      // Then
      expect((await pending)?.outcome).toBe("NOT_PREMIUM");
      expect(f.generator.getCallCount()).toBe(1);
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1) != null).toBe(true);
      expect(f.access.locks).toEqual([true]);
    },
  );

  it.each([
    { name: "picks 누락", raw: {} },
    {
      name: "모르는 요일",
      raw: { picks: [{ ...createSuggestionPick(), daysOfWeek: ["MONDAY"] }] },
    },
  ])(
    "[$name]처럼 schema에 맞지 않는 모델 출력은 거절하고 기존 제안을 바꾸지 않는다",
    async ({ raw }) => {
      // Given
      const f = createAiAssistanceFixture();
      seedPendingSuggestion(f);
      f.generator.setRawResponse(raw);
      // When
      const result = analyzeQueuedSuggestions(f);
      // Then
      await expect(result).rejects.toThrow();
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1) != null).toBe(true);
    },
  );

  it.each(["INVALID_OUTPUT", "TRUNCATED", "BLOCKED", "BAD_REQUEST"] as const)(
    "다시 불러도 같게 실패하는 %s는 잡 재시도로 던지지 않고 이번 분석을 건너뛴다",
    async (kind) => {
      // Given
      const f = createAiAssistanceFixture();
      seedPendingSuggestion(f);
      f.generator.setInvalidResponse(createAiGenerationError(kind));
      // When
      const { outcome } = await analyze(f);
      // Then
      expect(outcome).toBe("FAILED");
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
    },
  );

  it.each([
    ["HALTED", "AI_UNAVAILABLE"],
    ["UNAVAILABLE", "AI_UNAVAILABLE"],
    ["USER_SPEND_LIMITED", "SPEND_LIMIT_REACHED"],
  ] as const)("%s로 업체를 부르지 않았으면 잡 재시도 없이 %s로 끝낸다", async (kind, expected) => {
    // Given
    const f = createAiAssistanceFixture();
    f.generator.setInvalidResponse(createAiGenerationError(kind));
    // When
    const { outcome } = await analyze(f);
    // Then
    expect(outcome).toBe(expected);
    expect(f.repository.writes).toEqual([]);
  });

  it.each(["RATE_LIMITED", "OVERLOADED", "UPSTREAM", "TIMEOUT", "CIRCUIT_OPEN"] as const)(
    "일시 장애 %s는 잡이 다시 시도하도록 던진다",
    async (kind) => {
      // Given
      const f = createAiAssistanceFixture();
      f.generator.setInvalidResponse(createAiGenerationError(kind));
      // When
      const result = analyzeQueuedSuggestions(f);
      // Then
      await expect(result).rejects.toMatchObject({ kind });
      expect(f.repository.writes).toEqual([]);
    },
  );

  it("실제 기록 후보에 없는 id만 고르면 아무것도 저장하지 않고 기존 pending을 지킨다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture(), [
      createSuggestionPick({ candidateId: "a9" }),
      createSuggestionPick({ candidateId: "달리기 5km" }),
    ]);
    seedPendingSuggestion(f);
    // When
    const { outcome } = await analyze(f);
    // Then
    expect(outcome).toBe("NO_PATTERN_FOUND");
    expect(f.repository.created).toEqual([]);
    expect(f.repository.writes).toEqual([]);
    expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
  });

  it("후보와 이력만 프롬프트에 넣고 원본 할 일 배열과 날씨는 넣지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture(), []);
    // When
    await analyzeQueuedSuggestions(f);
    // Then
    const prompt = f.generator.getLastPrompt() ?? "";
    expect(prompt).toContain('"candidates"');
    expect(prompt).not.toContain('"todos"');
    expect(prompt).not.toContain('"weather"');
  });

  it.each(SUPPORTED_LOCALES)(
    "%s 월요일 실제 세 기록은 모델의 일요일·시각 선택을 서버 근거로 교정한다",
    async (locale) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture(), [
        createSuggestionPick({ daysOfWeek: ["SUN"], useRecordedTime: true }),
      ]);
      // When
      const { createdSuggestionCount: count } = await analyze(f, {
        timezone: "America/Los_Angeles",
        locale,
      });
      // Then
      expect(count).toBe(1);
      expect(f.repository.created[0]).toMatchObject({
        title: "책 읽기 10분",
        daysOfWeek: ["MON"],
        scheduledTime: null,
      });
      expect(f.repository.created[0]?.reason).toContain(locale === "ko" ? "월요일" : "Monday");
      expect(f.repository.created[0]?.reason).toContain("3");
    },
  );

  it("반복 기록에 같은 시각이 두 번 이상 있을 때만 그 시각을 제안에 쓴다", async () => {
    // Given
    const timed = usePickResponse(createAiAssistanceFixture(), [
      createSuggestionPick({ useRecordedTime: true }),
    ]);
    timed.activityReader.todos = timed.activityReader.todos.map((todo) => ({
      ...todo,
      scheduledTime: "19:30",
    }));
    const declined = usePickResponse(createAiAssistanceFixture(), [
      createSuggestionPick({ useRecordedTime: false }),
    ]);
    declined.activityReader.todos = timed.activityReader.todos;
    // When
    await analyzeQueuedSuggestions(timed);
    await analyzeQueuedSuggestions(declined);
    // Then
    expect(timed.repository.created[0]?.scheduledTime).toBe("19:30");
    expect(declined.repository.created[0]?.scheduledTime).toBeNull();
  });

  it("실제 반복 행동 여섯 개와 중복 선택 중 서로 다른 다섯 개만 저장한다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.activityReader.todos = Array.from({ length: 6 }, (_, n) =>
      ["2026-03-02", "2026-03-09", "2026-03-16"].map((startDate) =>
        createAnalysisTodo({ title: `행동${n} 읽기`, startDate }),
      ),
    ).flat();
    usePickResponse(
      f,
      ["a1", "a1", "a2", "a3", "a4", "a5", "a6"].map((candidateId) =>
        createSuggestionPick({ candidateId }),
      ),
    );
    // When
    const { createdSuggestionCount: count } = await analyze(f);
    // Then
    expect(count).toBe(5);
    expect(f.repository.created.map((row) => row.title)).toEqual(
      Array.from({ length: 5 }, (_, n) => `행동${n} 읽기`),
    );
    expect(f.generator.getCallCount()).toBe(1);
  });

  it("두 번 반복한 활동은 신뢰도 0.65로 저장하고 한 번뿐인 활동은 반복 제안에서 뺀다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.activityReader.todos = [
      createAnalysisTodo({ title: "책 읽기", startDate: "2026-03-09" }),
      createAnalysisTodo({ title: "책 읽기", startDate: "2026-03-16" }),
      createAnalysisTodo({ title: "스트레칭", startDate: "2026-03-16" }),
    ];
    usePickResponse(f, [
      createSuggestionPick({ candidateId: "a1" }),
      createSuggestionPick({ candidateId: "a2" }),
    ]);
    // When
    const { createdSuggestionCount: count } = await analyze(f);
    // Then
    expect(count).toBe(1);
    expect(f.repository.created[0]).toMatchObject({
      title: "책 읽기",
      confidence: 0.65,
      suggestedCategoryId: 7,
    });
  });

  it.each(["DISMISSED", "ACCEPTED"] as const)(
    "최근 %s 응답한 활동은 다시 제안하지 않고 기존 pending을 교체하지 않는다",
    async (status) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      f.activityReader.history = [{ title: "책 읽기 10분", status }];
      seedPendingSuggestion(f);
      // When
      const { createdSuggestionCount: count } = await analyze(f);
      // Then
      expect(count).toBe(0);
      expect(f.repository.created).toEqual([]);
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
    },
  );

  it.each([
    { title: "러닝", locale: "ko" as const, starter: "기록이 아직 1개", day: "수요일" },
    { title: "러닝 30분", locale: "ko" as const, starter: "기록이 아직 1개", day: "수요일" },
    {
      title: "Running",
      locale: "en" as const,
      starter: "You only have 1 record",
      day: "Wednesday",
    },
  ])(
    "$locale 1회 '$title' 기록의 시작 제안은 원본 제목·실제 요일만 쓰고 시각을 만들지 않는다",
    async ({ title, locale, starter, day }) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture(), [
        createSuggestionPick({ daysOfWeek: ["MON", "FRI"], useRecordedTime: true }),
      ]);
      f.activityReader.todos = [createAnalysisTodo({ title, startDate: "2026-03-18" })];
      // When
      const { createdSuggestionCount: count } = await analyze(f, { locale });
      // Then
      expect(count).toBe(1);
      expect(f.repository.created[0]).toMatchObject({
        title,
        daysOfWeek: ["WED"],
        scheduledTime: null,
        confidence: 0.55,
        matchedTodos: [],
      });
      expect(f.repository.created[0]?.reason).toContain(starter);
      expect(f.repository.created[0]?.reason).toContain(title);
      expect(f.repository.created[0]?.reason).toContain(day);
      expect(f.generator.getCallCount()).toBe(1);
    },
  );

  it("기록이 3개 미만이면 시작 제안은 최대 2개이고 신뢰도는 0.55다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.activityReader.todos = [
      createAnalysisTodo({ title: "산책", startDate: "2026-03-17" }),
      createAnalysisTodo({ title: "스트레칭", startDate: "2026-03-18" }),
    ];
    usePickResponse(
      f,
      ["a1", "a2"].map((candidateId) =>
        createSuggestionPick({ candidateId, daysOfWeek: ["TUE", "WED"] }),
      ),
    );
    // When
    await analyzeQueuedSuggestions(f);
    // Then
    expect(f.repository.created.map((row) => row.confidence)).toEqual([0.55, 0.55]);
    expect(f.repository.created.every((row) => row.matchedTodos.length === 0)).toBe(true);
  });

  it("다른 활동의 기록 시각을 시작 제안에 붙이지 않는다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.activityReader.todos = [
      createAnalysisTodo({ title: "러닝", startDate: "2026-03-18" }),
      createAnalysisTodo({ title: "독서", scheduledTime: "19:30" }),
    ];
    usePickResponse(f, [createSuggestionPick({ candidateId: "a2", useRecordedTime: true })]);
    // When
    await analyzeQueuedSuggestions(f);
    // Then
    expect(f.repository.created[0]).toMatchObject({ title: "러닝", scheduledTime: null });
  });

  it("보낼 수 있는 AI 업체가 없으면 제안을 저장하지 않고 건너뛴다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    f.generator.setAvailable(false);
    // When
    const { outcome } = await analyze(f);
    // Then
    expect(outcome).toBe("AI_UNAVAILABLE");
    expect(f.repository.writes).toEqual([]);
  });

  it.each([
    {
      name: "구독이 끝난 사용자",
      arrange: (f: Fixture) => {
        f.access.subscriptionStatus = "EXPIRED";
      },
      expected: { outcome: "NOT_PREMIUM", recentTodoCount: null, createdSuggestionCount: 0 },
    },
    {
      name: "AI 데이터 처리를 거부한 사용자",
      arrange: (f: Fixture) => {
        f.aiDataSharingConsent.decision = "DECLINED";
      },
      expected: { outcome: "CONSENT_MISSING", recentTodoCount: null, createdSuggestionCount: 0 },
    },
    {
      name: "최근 기록이 없는 사용자",
      arrange: (f: Fixture) => {
        f.activityReader.todos = [];
      },
      expected: { outcome: "NO_RECENT_TODOS", recentTodoCount: 0, createdSuggestionCount: 0 },
    },
    {
      name: "모델이 고른 것이 없는 분석",
      arrange: (f: Fixture) => usePickResponse(f, []),
      expected: { outcome: "NO_PATTERN_FOUND", recentTodoCount: 3, createdSuggestionCount: 0 },
    },
    {
      name: "킬 스위치로 멈춘 생성",
      arrange: (f: Fixture) => f.generator.setInvalidResponse(createAiGenerationError("HALTED")),
      expected: { outcome: "AI_UNAVAILABLE", recentTodoCount: 3, createdSuggestionCount: 0 },
    },
    {
      name: "사용자 비용 한도에 걸린 생성",
      arrange: (f: Fixture) =>
        f.generator.setInvalidResponse(createAiGenerationError("USER_SPEND_LIMITED")),
      expected: { outcome: "SPEND_LIMIT_REACHED", recentTodoCount: 3, createdSuggestionCount: 0 },
    },
    {
      name: "다시 불러도 같게 실패하는 생성",
      arrange: (f: Fixture) => f.generator.setInvalidResponse(createAiGenerationError("BLOCKED")),
      expected: { outcome: "FAILED", recentTodoCount: 3, createdSuggestionCount: 0 },
    },
    {
      name: "제안을 만든 분석",
      arrange: (f: Fixture) => usePickResponse(f),
      expected: { outcome: "SUGGESTIONS_CREATED", recentTodoCount: 3, createdSuggestionCount: 1 },
    },
  ])("[$name]은 오늘 실행 기록을 [$expected.outcome]으로 끝낸다", async ({ arrange, expected }) => {
    // Given
    const f = createAiAssistanceFixture();
    await seedQueuedRun(f);
    arrange(f);
    // When
    const result = await analyzeQueuedSuggestions(f);
    // Then
    expect(result).toEqual({ ...expected, trigger: "SCHEDULED" });
    expect(await findRun(f)).toMatchObject({
      status: "FINISHED",
      localDate: AI_ASSISTANCE_TODAY,
      startedAt: expect.any(Temporal.Instant),
      finishedAt: expect.any(Temporal.Instant),
      ...expected,
    });
  });

  it.each([
    {
      name: "이미 반복 중인 할 일뿐인 기록",
      arrange: (f: Fixture) => {
        f.repeatingTitleReader.titles = ["책 읽기 10분"];
      },
    },
    {
      name: "모두 한 번씩만 적은 기록",
      arrange: (f: Fixture) => {
        f.activityReader.todos = ["산책", "독서", "청소"].map((title) =>
          createAnalysisTodo({ title }),
        );
      },
    },
  ])(
    "[$name]처럼 후보가 없으면 AI를 부르지 않고 NO_PATTERN_FOUND로 끝낸다",
    async ({ arrange }) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      arrange(f);
      // When
      const { outcome } = await analyze(f);
      // Then
      expect(outcome).toBe("NO_PATTERN_FOUND");
      expect(f.generator.getCallCount()).toBe(0);
      expect(f.repository.writes).toEqual([]);
    },
  );

  it("제안 저장과 실행 기록 종료는 사용자 잠금 뒤 같은 트랜잭션에서 한다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    await seedQueuedRun(f);
    // When
    await analyzeQueuedSuggestions(f);
    // Then
    expect(f.unitOfWork.runs).toBe(2);
    expect(f.access.locks).toEqual([true]);
    expect(f.mutationLock.acquiredKeys).toEqual([[RUN_LOCK_KEY], [RUN_LOCK_KEY]]);
    expect(f.repository.created).toHaveLength(1);
    expect(await findRun(f)).toMatchObject({ status: "FINISHED", createdSuggestionCount: 1 });
  });

  it.each([
    { isFinalAttempt: false, expected: { status: "RUNNING", outcome: null } },
    { isFinalAttempt: true, expected: { status: "FINISHED", outcome: "FAILED" } },
  ])(
    "일시 장애는 마지막 시도($isFinalAttempt)에서만 실패로 남기고 잡에는 다시 던진다",
    async ({ isFinalAttempt, expected }) => {
      // Given
      const f = createAiAssistanceFixture();
      await seedQueuedRun(f);
      f.generator.setInvalidResponse(createAiGenerationError("TIMEOUT"));
      // When
      const result = analyzeQueuedSuggestions(f, { isFinalAttempt });
      // Then
      await expect(result).rejects.toMatchObject({ kind: "TIMEOUT" });
      expect(await findRun(f)).toMatchObject(expected);
    },
  );

  it.each([
    ["SCHEDULED", "background"],
    ["ON_DEMAND", "interactive"],
  ] as const)("%s 분석은 AI 작업 분류 %s로 부른다", async (trigger, taskClass) => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    // When
    await analyzeQueuedSuggestions(f, { trigger });
    // Then
    expect(f.generator.getLastRequest()).toMatchObject({ task: "suggestion", taskClass });
  });

  it("같은 날 RUNNING 재시도는 첫 시작 시각을 유지하고 제안을 한 번 만든다", async () => {
    // Given
    const f = createAiAssistanceFixture();
    const startedAt = f.clock.now();
    f.generator.setInvalidResponse(createAiGenerationError("TIMEOUT"));
    await expect(analyzeQueuedSuggestions(f)).rejects.toMatchObject({ kind: "TIMEOUT" });
    f.clock.advanceBy({ minutes: 1 });
    f.generator.clear();
    usePickResponse(f);

    // When
    const result = await analyzeQueuedSuggestions(f, { isFinalAttempt: true });

    // Then
    expect(result?.outcome).toBe("SUGGESTIONS_CREATED");
    expect(f.repository.created).toHaveLength(1);
    const run = await findRun(f);
    expect(run?.status).toBe("FINISHED");
    expect(run?.startedAt?.equals(startedAt)).toBe(true);
  });

  it("활동 조회 중 다음 날 요청이 오면 전날 기록을 AI로 보내지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    f.activityReader.beforeReturn = async () => {
      f.clock.advanceBy({ hours: 24 });
      await f.request.execute({ userId: f.userId });
    };

    // When
    const result = await analyzeQueuedSuggestions(f);

    // Then
    expect(result).toBeNull();
    expect(f.generator.getCallCount()).toBe(0);
    expect(f.repository.writes).toEqual([]);
    expect(await findRun(f)).toMatchObject({ status: "QUEUED", trigger: "ON_DEMAND" });
  });

  it.each([
    { name: "제안 있음", picks: [createSuggestionPick()] },
    { name: "제안 없음", picks: [] },
  ])("[$name] 전날 응답과 재전달은 다음 날 분석 요청과 기존 제안을 보존한다", async ({ picks }) => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture(), picks);
    const command = createAnalyzeCommand(f);
    f.generator.beforeResult = async () => {
      f.clock.advanceBy({ hours: 12 });
      await f.dispatch.execute({
        targets: [{ userId: UserId.reconstitute(f.userId), timezone: command.timezone }],
      });
      seedPendingSuggestion(f);
    };

    // When
    const late = await analyzeQueuedSuggestions(f);
    f.generator.beforeResult = undefined;
    usePickResponse(f, picks);
    const replay = await f.analyze.execute(command);

    // Then
    expect(late).toBeNull();
    expect(replay).toBeNull();
    expect(f.generator.getCallCount()).toBe(1);
    expect(f.repository.writes).toEqual([]);
    expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
    const run = await findRun(f);
    expect(run).toMatchObject({ status: "QUEUED", trigger: "SCHEDULED", outcome: null });
    expect(run?.localDate.equals(AI_ASSISTANCE_TODAY.add({ days: 1 }))).toBe(true);
    expect(f.logger.messagesAt("log")).not.toContainEqual(
      expect.objectContaining({ event: SuggestionLogEvent.ANALYSIS_FINISHED }),
    );
  });

  it("전날 마지막 시도가 실패해도 다음 날 요청을 실패로 기록하지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    f.generator.beforeResult = async () => {
      f.clock.advanceBy({ hours: 24 });
      await f.request.execute({ userId: f.userId });
      throw createAiGenerationError("TIMEOUT");
    };

    // When
    const result = analyzeQueuedSuggestions(f, { isFinalAttempt: true });

    // Then
    await expect(result).rejects.toMatchObject({ kind: "TIMEOUT" });
    expect(await findRun(f)).toMatchObject({
      status: "QUEUED",
      trigger: "ON_DEMAND",
      outcome: null,
    });
    expect(f.logger.messagesAt("warn")).not.toContainEqual(
      expect.objectContaining({ event: SuggestionLogEvent.ANALYSIS_FINISHED }),
    );
  });

  it.each(["FINISHED", "RUNNING"] as const)(
    "같은 날짜라도 먼저 끝났거나 다시 요청한 %s 기록은 늦은 응답으로 덮지 않는다",
    async (status) => {
      // Given
      const f = usePickResponse(createAiAssistanceFixture());
      const now = f.clock.now();
      const replacement = createSuggestionAnalysisRunFixture({
        userId: f.userId,
        localDate: AI_ASSISTANCE_TODAY,
        status,
        queuedAt: status === "RUNNING" ? now.add({ minutes: 1 }) : now,
        startedAt: now.add({ minutes: 1 }),
        finishedAt: status === "FINISHED" ? now.add({ minutes: 2 }) : null,
        outcome: status === "FINISHED" ? "NO_PATTERN_FOUND" : null,
      });
      f.generator.beforeResult = async () => {
        await f.runs.save(replacement);
        seedPendingSuggestion(f);
      };

      // When
      const result = await analyzeQueuedSuggestions(f);

      // Then
      expect(result).toBeNull();
      expect(await findRun(f)).toEqual(replacement.toPrimitives());
      expect(f.repository.writes).toEqual([]);
      expect(f.repository.primitivesOf(1)?.status).toBe("PENDING");
    },
  );

  it("같은 날 지금 받기 요청에 아침 배치가 재전달되면 AI를 부르지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    await f.request.execute({ userId: f.userId });
    const before = await findRun(f);

    // When
    const result = await f.analyze.execute(createAnalyzeCommand(f));

    // Then
    expect(result).toBeNull();
    expect(f.generator.getCallCount()).toBe(0);
    expect(await findRun(f)).toEqual(before);
  });

  it("이미 끝난 날의 같은 job이 다시 오면 AI·제안 교체 없이 끝내고 실행 기록을 바꾸지 않는다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    seedPendingSuggestion(f);
    await f.runs.save(
      createSuggestionAnalysisRunFixture({
        userId: f.userId,
        localDate: AI_ASSISTANCE_TODAY,
        status: "FINISHED",
        outcome: "SUGGESTIONS_CREATED",
        createdSuggestionCount: 1,
      }),
    );
    const before = await findRun(f);
    // When
    const result = await analyzeQueuedSuggestions(f);
    // Then
    expect(result).toBeNull();
    expect(f.generator.getCallCount()).toBe(0);
    expect(f.repository.writes).toEqual([]);
    expect(await findRun(f)).toEqual(before);
  });

  it("실행 기록이 없는 job은 AI를 부르지 않고 기록 없이 끝낸다", async () => {
    // Given
    const f = usePickResponse(createAiAssistanceFixture());
    // When
    const result = await f.analyze.execute(createAnalyzeCommand(f));
    // Then
    expect(result).toBeNull();
    expect(f.generator.getCallCount()).toBe(0);
    expect(await findRun(f)).toBeUndefined();
  });
});
