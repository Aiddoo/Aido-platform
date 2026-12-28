import type { TodoRepeat } from "@aido/api/contracts/todo/v1";
import { ErrorCode } from "@aido/api/errors";
import { MEMO_LIMITS, PLAN_CATALOG, TODO_LIMITS } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";

import { AiGeneratorPort } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import { TodoPlanReaderPort } from "#api/modules/planning/todos/planning-todos-queries.public";
import { ApplyActionPlanUseCase } from "#api/modules/voice/plan-applications/application/use-cases/apply-action-plan.use-case";
import { CreateQuickPlanUseCase } from "#api/modules/voice/plan-applications/application/use-cases/create-quick-plan.use-case";
import { DigestVoiceNoteUseCase } from "#api/modules/voice/voice-digests/application/use-cases/digest-voice-note.use-case";
import { requireRecord } from "#api/platform/database/database-error.util";
import {
  memo as memoTable,
  planApplication,
  quotaCharge,
  quotaUsage,
  todo as todoTable,
  todoCategory,
  todoSeries,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { instantFromDate } from "#api/shared/domain/time/instant";
import { plainDateFromDate } from "#api/shared/domain/time/plain-date";
import {
  createAiGenerationError,
  FakeAiGenerator,
} from "#test/doubles/ai-assistance/fake-ai.generator";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  digestDraft,
  memoActionDraft,
  todoActionDraft,
} from "#test/fixtures/voice/voice-plan.fixture";
import { createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "../../../e2e/helpers/e2e-app-factory.js";

const FREE_AI_LIMIT = PLAN_CATALOG.AI_PARSE.free;
const AT = new Date("2027-01-04T03:00:00.000Z");

describe("계획 사용량·멱등 적용 (실제 PostgreSQL)", () => {
  const statements: string[] = [];
  let database: TestDatabase;
  let client: TestDatabaseClient;
  let context: E2eTestContext;
  let aiGenerator: FakeAiGenerator;
  let quickPlan: CreateQuickPlanUseCase;
  let digest: DigestVoiceNoteUseCase;
  let apply: ApplyActionPlanUseCase;
  let todoPlanReader: TodoPlanReaderPort;
  let userId: string;
  let categoryId: number;

  beforeAll(async () => {
    database = new TestDatabase({
      createClient: (url) => createTestClient(url, { max: 10 }, (query) => statements.push(query)),
    });
    client = await database.start();
    aiGenerator = new FakeAiGenerator();
    context = await createE2eApp({
      testDatabase: database,
      customizeBuilder: (builder) =>
        builder.overrideProvider(AiGeneratorPort).useValue(aiGenerator),
      additionalResetters: [() => aiGenerator.clear()],
    });
    quickPlan = context.module.get(CreateQuickPlanUseCase);
    digest = context.module.get(DigestVoiceNoteUseCase);
    apply = context.module.get(ApplyActionPlanUseCase);
    todoPlanReader = context.module.get(TodoPlanReaderPort);
  });

  beforeEach(async () => {
    await context.reset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AT);
    const user = createUserRowFixture({
      id: createEntityId(),
      email: "voice-plan@example.com",
      userTag: "VOICEP01",
      aiUsageCount: 0,
      aiUsageResetAt: instantFromDate(AT),
      subscriptionStatus: "FREE",
      createdAt: instantFromDate(AT),
      updatedAt: instantFromDate(AT),
    });
    await client.insert(userTable).values(user);
    userId = user.id;
    const [category] = await client
      .insert(todoCategory)
      .values({
        userId,
        name: "업무",
        color: "#000000",
        sortOrder: 0,
        updatedAt: instantFromDate(AT),
      })
      .returning({ id: todoCategory.id });
    if (category == null) {
      throw new Error("category insert failed");
    }
    categoryId = category.id;
  });

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    if (context) {
      await destroyE2eApp(context);
    } else {
      await database?.stop();
    }
  });

  function runQuickPlan(idempotencyKey: string, text = "내일 회의록 보내기") {
    return quickPlan.execute({
      userId,
      text,
      source: "VOICE",
      idempotencyKey,
      timezone: "Asia/Seoul",
      requestedLocale: "ko",
      spokenAt: null,
      appVersion: undefined,
    });
  }

  function todoAction(key = "todo-0", title = "회의록 보내기") {
    return {
      type: "CREATE_TODO" as const,
      key,
      title,
      categoryId,
      startDate: "2027-01-05",
      endDate: null,
      scheduledTime: "09:00",
      repeat: null,
      visibility: null,
      items: [{ title: "슬라이드" }],
    };
  }

  function runApply(
    actions: Parameters<ApplyActionPlanUseCase["execute"]>[0]["actions"],
    key = "apply-1",
  ) {
    return apply.execute({
      userId,
      timezone: "Asia/Seoul",
      source: "QUICK_VOICE",
      sourceMemoId: undefined,
      actions,
      idempotencyKey: key,
    });
  }

  function runApplyFromMemo(
    sourceMemoId: number,
    actions: Parameters<ApplyActionPlanUseCase["execute"]>[0]["actions"],
    targetUserId = userId,
  ) {
    return apply.execute({
      userId: targetUserId,
      timezone: "Asia/Seoul",
      source: "MEMO",
      sourceMemoId,
      actions,
      idempotencyKey: "memo-key",
    });
  }

  async function insertMemo(ownerId: string) {
    const [row] = await client
      .insert(memoTable)
      .values({
        userId: ownerId,
        content: "원본 메모",
        sortOrder: 0,
        updatedAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
      })
      .returning({ id: memoTable.id });
    if (row == null) {
      throw new Error("memo insert failed");
    }
    return row.id;
  }

  async function memoExists(memoId: number) {
    const rows = await client.select().from(memoTable).where(eq(memoTable.id, memoId));
    return rows.length === 1;
  }

  async function usedAiCount() {
    const [row] = await client
      .select({ count: userTable.aiUsageCount })
      .from(userTable)
      .where(eq(userTable.id, userId));
    return row?.count;
  }

  async function userTodos() {
    return client.select().from(todoTable).where(eq(todoTable.userId, userId));
  }

  async function seedOpenTodos(count: number) {
    await client.insert(todoTable).values(
      Array.from({ length: count }, (_, index) => ({
        userId,
        categoryId,
        title: `할 일 ${index}`,
        startDate: plainDateFromDate(AT),
        sortOrder: index,
        updatedAt: instantFromDate(AT),
      })),
    );
  }

  describe("예약·환불", () => {
    it("남은 횟수보다 많은 요청이 동시에 와도 한도를 넘지 않는다", async () => {
      // Given
      await client
        .update(userTable)
        .set({ aiUsageCount: FREE_AI_LIMIT - 2 })
        .where(eq(userTable.id, userId));
      aiGenerator.setDefaultResponse({});
      for (let index = 0; index < 6; index += 1) {
        aiGenerator.setRawResponse({ todos: [todoActionDraft()], memo: null });
      }

      // When
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, index) => runQuickPlan(`key-${index}`)),
      );

      // Then
      const succeeded = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      expect(succeeded).toHaveLength(2);
      for (const result of rejected) {
        expect(result.reason).toMatchObject({ errorCode: ErrorCode.AI_1303 });
      }
      expect(await usedAiCount()).toBe(FREE_AI_LIMIT);
      expect(aiGenerator.getCallCount()).toBe(2);
    });

    it("같은 키가 동시에 와도 AI를 한 번만 부르고 한 번만 차감한다", async () => {
      // Given
      aiGenerator.setRawResponse({ todos: [todoActionDraft()], memo: null });
      aiGenerator.setDelay(50);

      // When
      const results = await Promise.allSettled(
        Array.from({ length: 4 }, () => runQuickPlan("same-key")),
      );

      // Then
      const rejected = results.filter((result) => result.status === "rejected");
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      for (const result of rejected) {
        expect(result.reason).toMatchObject({ errorCode: ErrorCode.AI_1314 });
      }
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await usedAiCount()).toBe(1);
    });

    it("AI 실패는 정확히 한 번 환불하고 원장에 사유를 남긴다", async () => {
      // Given
      aiGenerator.setInvalidResponse(createAiGenerationError("TIMEOUT"));

      // When
      const failure = runQuickPlan("key-1");

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1301,
        details: { charged: false },
      });
      expect(await usedAiCount()).toBe(0);
      const charges = await client.select().from(quotaCharge).where(eq(quotaCharge.userId, userId));
      expect(charges).toEqual([
        expect.objectContaining({
          status: "REFUNDED",
          refundReason: "FAILED",
          reason: "quick-plan",
          attempt: 1,
        }),
      ]);
    });

    function runDigest(idempotencyKey: string) {
      return digest.execute({
        userId,
        text: "오늘 회의는 좋았습니다.",
        durationSeconds: 60,
        segments: [],
        idempotencyKey,
        timezone: "Asia/Seoul",
        requestedLocale: "ko",
        spokenAt: null,
        appVersion: undefined,
        notifyWhenDone: null,
      });
    }

    async function voiceNoteUsage() {
      const usage = await client.select().from(quotaUsage).where(eq(quotaUsage.userId, userId));
      return usage.map((row) => row.used);
    }

    it("할 일이 0개여도 요약을 돌려준 녹음 정리는 VOICE_NOTE 1회를 확정하고 재요청도 같다", async () => {
      // Given
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));

      // When
      const first = await runDigest("digest-1");
      const second = await runDigest("digest-1");

      // Then
      expect([first.charged, second.charged]).toEqual([true, true]);
      expect(second.summary).toBe(first.summary);
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await voiceNoteUsage()).toEqual([1]);
      const charges = await client.select().from(quotaCharge).where(eq(quotaCharge.userId, userId));
      expect(charges).toEqual([
        expect.objectContaining({ status: "COMMITTED", attempt: 1, refundReason: null }),
      ]);
    });

    it("돌려줄 내용이 전혀 없는 녹음 정리는 한 번 환불하고 AI_1302다", async () => {
      // Given
      aiGenerator.setRawResponse(digestDraft({ title: "", summary: "", keyPoints: [], todos: [] }));

      // When
      const failure = runDigest("digest-1");

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1302,
        details: { charged: false },
      });
      expect(await voiceNoteUsage()).toEqual([0]);
      const charges = await client.select().from(quotaCharge).where(eq(quotaCharge.userId, userId));
      expect(charges).toEqual([
        expect.objectContaining({ status: "REFUNDED", refundReason: "NO_ACTION", attempt: 1 }),
      ]);
    });

    it("AI 실패한 녹음 정리는 한 번 환불하고 charged:false다", async () => {
      // Given
      aiGenerator.setInvalidResponse(createAiGenerationError("TIMEOUT"));

      // When
      const failure = runDigest("digest-1");

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1301,
        details: { charged: false },
      });
      expect(await voiceNoteUsage()).toEqual([0]);
    });

    it("원장에는 말한 내용 없이 지문 해시만 남는다", async () => {
      // Given
      aiGenerator.setRawResponse({ todos: [todoActionDraft()], memo: null });

      // When
      await runQuickPlan("key-1", "비밀스러운 내용");

      // Then
      const [charge] = await client
        .select()
        .from(quotaCharge)
        .where(eq(quotaCharge.userId, userId));
      expect(charge?.requestHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(charge)).not.toContain("비밀");
    });

    it("같은 키로 내용이 다르면 AI_1318이고 사용량이 그대로다", async () => {
      // Given
      aiGenerator.setRawResponse({ todos: [todoActionDraft()], memo: null });
      await runQuickPlan("key-1");

      // When
      const reused = runQuickPlan("key-1", "다른 내용");

      // Then
      await expect(reused).rejects.toMatchObject({ errorCode: ErrorCode.AI_1318 });
      expect(await usedAiCount()).toBe(1);
    });
  });

  describe("적용", () => {
    it("차감 없이 할 일과 메모를 저장하고 멱등 기록에는 id만 남긴다", async () => {
      // Given
      const memoAction = {
        type: "CREATE_MEMO" as const,
        key: "memo-0",
        title: "제목",
        content: "내용",
      };

      // When
      const result = await runApply([todoAction(), memoAction]);

      // Then
      expect(result.todos[0]).toMatchObject({ title: "회의록 보내기", isAllDay: false });
      expect(result.todos[0]?.items).toHaveLength(1);
      expect(result.memo?.content).toBe("제목\n내용");
      expect(await usedAiCount()).toBe(0);
      expect(aiGenerator.getCallCount()).toBe(0);
      const [record] = await client
        .select()
        .from(planApplication)
        .where(eq(planApplication.userId, userId));
      expect(record?.todoIds).toEqual(result.todos.map((todo) => todo.id));
      expect(record?.memoId).toBe(result.memo?.id);
      expect(JSON.stringify(record)).not.toContain("회의록");
    });

    it("말한 중요도와 알림을 저장하고 1.19.0 앱처럼 없이 보내면 할 일의 기본값이다", async () => {
      // Given
      const spoken = { ...todoAction(), priority: "HIGH" as const, reminderMinutes: [10] };
      const released = todoAction("todo-1", "견적서 보내기");

      // When
      await runApply([spoken, released]);

      // Then
      const todos = await userTodos();
      const saved = todos.map(({ title, priority, reminderMinutes }) => ({
        title,
        priority,
        reminderMinutes,
      }));
      expect(saved).toEqual(
        expect.arrayContaining([
          { title: "회의록 보내기", priority: "HIGH", reminderMinutes: [10] },
          { title: "견적서 보내기", priority: "NONE", reminderMinutes: null },
        ]),
      );
    });

    it("같은 키가 동시에 와도 한 번만 만들고 같은 결과를 돌려준다", async () => {
      // Given
      const actions = [todoAction()];

      // When
      const results = await Promise.all(Array.from({ length: 5 }, () => runApply(actions)));

      // Then
      const todos = await userTodos();
      expect(todos).toHaveLength(1);
      for (const result of results) {
        expect(result.todos.map((todo) => todo.id)).toEqual(todos.map((todo) => todo.id));
      }
    });

    it("같은 키로 고친 내용을 보내면 AI_1318이고 새로 만들지 않는다", async () => {
      // Given
      await runApply([todoAction()]);

      // When
      const reused = runApply([todoAction("todo-0", "고친 제목")]);

      // Then
      await expect(reused).rejects.toMatchObject({ errorCode: ErrorCode.AI_1318 });
      expect(await userTodos()).toHaveLength(1);
    });

    it("재요청 전에 사용자가 순서를 바꿔도 처음과 같은 차례로 돌려준다", async () => {
      // Given
      const actions = [todoAction("todo-0", "첫째"), todoAction("todo-1", "둘째")];
      const first = await runApply(actions);
      await client
        .update(todoTable)
        .set({ sortOrder: -1 })
        .where(eq(todoTable.id, first.todos[1]?.id ?? 0));
      // When
      const replayed = await runApply(actions);
      // Then
      expect(replayed.todos.map((todo) => todo.title)).toEqual(["첫째", "둘째"]);
    });

    it("재요청 전에 사용자가 지운 할 일은 돌려주지도 다시 만들지도 않는다", async () => {
      // Given
      const first = await runApply([todoAction()]);
      await client.delete(todoTable).where(eq(todoTable.id, first.todos[0]?.id ?? 0));

      // When
      const second = await runApply([todoAction()]);

      // Then
      expect(second.todos).toEqual([]);
      expect(await userTodos()).toHaveLength(0);
    });

    it("메모 개수 상한에 걸리면 앞서 만든 할 일과 멱등 기록까지 모두 되돌린다", async () => {
      // Given
      await client.insert(memoTable).values(
        Array.from({ length: MEMO_LIMITS.MAX_PER_USER }, (_, index) => ({
          userId,
          content: `메모 ${index}`,
          sortOrder: index,
          updatedAt: Temporal.Instant.fromEpochMilliseconds(AT.getTime()),
        })),
      );
      const memoAction = {
        type: "CREATE_MEMO" as const,
        key: "memo-0",
        title: "",
        content: "내용",
      };

      // When
      const failure = runApply([todoAction(), memoAction]);

      // Then
      await expect(failure).rejects.toMatchObject({ errorCode: ErrorCode.MEMO_2003 });
      expect(await userTodos()).toHaveLength(0);
      const records = await client
        .select()
        .from(planApplication)
        .where(eq(planApplication.userId, userId));
      expect(records).toHaveLength(0);
    });

    it.each<{ name: string; repeat: TodoRepeat }>([
      {
        name: "격주",
        repeat: { frequency: "WEEKLY", interval: 2, weekdays: ["TUE"], end: { type: "NEVER" } },
      },
      { name: "매월", repeat: { frequency: "MONTHLY", monthDay: 15, end: { type: "NEVER" } } },
      {
        name: "횟수 종료",
        repeat: { frequency: "DAILY", end: { type: "COUNT", count: 3 } },
      },
    ])("$name 반복은 규칙과 회차를 만들고 응답에는 첫 회차만 담는다", async ({ repeat }) => {
      // Given
      const action = { ...todoAction(), repeat };

      // When
      const result = await runApply([action]);

      // Then
      const [series] = await client.select().from(todoSeries).where(eq(todoSeries.userId, userId));
      const occurrences = await userTodos();
      expect(series).toBeDefined();
      expect(occurrences.length).toBeGreaterThan(0);
      expect(occurrences.every((todo) => todo.seriesId === series?.id)).toBe(true);
      expect(result.todos).toHaveLength(1);
      const replayed = await runApply([action]);
      expect(replayed.todos.map((todo) => todo.id)).toEqual(result.todos.map((todo) => todo.id));
      expect(await userTodos()).toHaveLength(occurrences.length);
    });

    it("단일과 반복을 섞어 보내면 보낸 차례로 저장하고 반복은 첫 회차만 돌려준다", async () => {
      // Given
      const repeat = { frequency: "DAILY", end: { type: "COUNT", count: 3 } } as const;
      const actions = [
        todoAction("todo-0", "장보기"),
        { ...todoAction("todo-1", "물 마시기"), repeat },
        { ...todoAction("todo-2", "회의"), scheduledTime: null, items: [] },
        todoAction("todo-3", "운동"),
      ];

      // When
      const result = await runApply(actions);

      // Then
      expect(
        result.todos.map((todo) => [todo.title, todo.occurrenceDate, todo.items.length]),
      ).toEqual([
        ["장보기", null, 1],
        ["물 마시기", "2027-01-05", 1],
        ["회의", null, 0],
        ["운동", null, 1],
      ]);
      const stored = await userTodos();
      expect(
        stored
          .toSorted((left, right) => left.sortOrder - right.sortOrder)
          .map((todo) => [todo.title, todo.scheduledLocalTime]),
      ).toEqual([
        ["장보기", "09:00"],
        ["물 마시기", "09:00"],
        ["물 마시기", "09:00"],
        ["물 마시기", "09:00"],
        ["회의", null],
        ["운동", "09:00"],
      ]);
    });

    it("단일 할 일은 1개든 10개든 같은 수의 쿼리로 저장한다", async () => {
      // Given
      const planOf = (count: number) =>
        Array.from({ length: count }, (_, index) => todoAction(`todo-${index}`, `할 일 ${index}`));
      const countStatements = async (count: number) => {
        statements.length = 0;
        await runApply(planOf(count), `query-count-${count}`);
        return statements.length;
      };

      // When
      const forOne = await countStatements(1);
      const forTen = await countStatements(10);

      // Then
      expect(forTen).toBe(forOne);
      expect(await userTodos()).toHaveLength(11);
    });

    describe("여러 줄이 막힐 때", () => {
      const REPEAT = { frequency: "DAILY", end: { type: "COUNT", count: 3 } } as const;

      function planned(title: string, overrides: { endDate?: string; repeat?: TodoRepeat } = {}) {
        return { ...todoAction(title, title), ...overrides };
      }

      it.each([
        {
          name: "자리가 없는 줄이 먼저면 센 개수를 실은 TODO_0811",
          lines: () => [
            planned("들어감"),
            planned("넘침"),
            planned("종료일 있는 반복", { endDate: "2027-01-06", repeat: REPEAT }),
          ],
          error: {
            errorCode: ErrorCode.TODO_0811,
            details: {
              activeCount: TODO_LIMITS.MAX_PER_CATEGORY,
              maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY,
            },
          },
        },
        {
          name: "종료일이 빠른 줄이 먼저면 두 날짜를 실은 SYS_0002",
          lines: () => [
            planned("들어감"),
            planned("거꾸로", { endDate: "2027-01-04" }),
            planned("넘침"),
          ],
          error: {
            errorCode: ErrorCode.SYS_0002,
            details: { startDate: "2027-01-05", endDate: "2027-01-04" },
          },
        },
        {
          name: "반복 줄이 먼저면 막힌 칸을 실은 TODO_0845",
          lines: () => [
            planned("종료일 있는 반복", { endDate: "2027-01-06", repeat: REPEAT }),
            planned("거꾸로", { endDate: "2027-01-04" }),
          ],
          error: { errorCode: ErrorCode.TODO_0845, details: { field: "endDate" } },
        },
      ])("[$name]이고 하나도 남지 않는다", async ({ lines, error }) => {
        // Given
        const existing = TODO_LIMITS.MAX_PER_CATEGORY - 1;
        await seedOpenTodos(existing);

        // When
        const failure = runApply(lines());

        // Then
        await expect(failure).rejects.toMatchObject(error);
        expect(await userTodos()).toHaveLength(existing);
        expect(await client.$count(todoSeries)).toBe(0);
        expect(await client.$count(planApplication)).toBe(0);
      });
    });

    it("다른 사용자의 카테고리는 AI_1315로 거절한다", async () => {
      // Given
      const action = { ...todoAction(), categoryId: categoryId + 1000 };

      // When
      const failure = runApply([action]);

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1315,
        details: { reason: "CATEGORY_NOT_OWNED", categoryIds: [categoryId + 1000] },
      });
      expect(await userTodos()).toHaveLength(0);
    });
  });

  describe("메모에서 만든 계획", () => {
    it("메모만 교체하면 카테고리를 조회하지 않고, 새 메모를 지운 뒤 재시도해도 다시 만들지 않는다", async () => {
      // Given
      const memoId = await insertMemo(userId);
      const actions = [{ type: "CREATE_MEMO", key: "memo-0", ...memoActionDraft() }] as const;
      statements.length = 0;

      // When
      const first = await runApplyFromMemo(memoId, actions);
      await client.delete(memoTable).where(eq(memoTable.id, requireRecord(first.memo).id));
      const replayed = await runApplyFromMemo(memoId, actions);

      // Then
      expect(first.memo?.content).toBe("아이디어\n온보딩 문구 다듬기");
      expect(replayed).toEqual({ todos: [], memo: null });
      expect(statements.filter((query) => query.includes('"TodoCategory"'))).toEqual([]);
      expect(await client.$count(memoTable)).toBe(0);
      expect(await client.$count(planApplication)).toBe(1);
    });

    it("저장에 성공하면 원본 메모를 지운다", async () => {
      // Given
      const memoId = await insertMemo(userId);

      // When
      const result = await runApplyFromMemo(memoId, [todoAction()]);

      // Then
      expect(result.todos).toHaveLength(1);
      expect(await memoExists(memoId)).toBe(false);
    });

    it("할 일 생성에 실패하면 앞서 만든 할 일을 되돌리고 메모가 남는다", async () => {
      // Given
      const memoId = await insertMemo(userId);
      await seedOpenTodos(TODO_LIMITS.MAX_PER_CATEGORY - 1);

      // When
      const failure = runApplyFromMemo(memoId, [todoAction("todo-0"), todoAction("todo-1")]);

      // Then
      await expect(failure).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0811 });
      expect(await userTodos()).toHaveLength(TODO_LIMITS.MAX_PER_CATEGORY - 1);
      expect(await memoExists(memoId)).toBe(true);
      const records = await client
        .select()
        .from(planApplication)
        .where(eq(planApplication.userId, userId));
      expect(records).toHaveLength(0);
    });

    it("같은 키의 재요청은 이미 지운 메모 때문에 실패하지 않고 같은 결과를 준다", async () => {
      // Given
      const memoId = await insertMemo(userId);
      const first = await runApplyFromMemo(memoId, [todoAction()]);

      // When
      const second = await runApplyFromMemo(memoId, [todoAction()]);

      // Then
      expect(second.todos.map((todo) => todo.id)).toEqual(first.todos.map((todo) => todo.id));
      expect(await userTodos()).toHaveLength(1);
    });

    it("같은 키가 동시에 와도 메모를 한 번만 지우고 모두 성공한다", async () => {
      // Given
      const memoId = await insertMemo(userId);

      // When
      const results = await Promise.all(
        Array.from({ length: 4 }, () => runApplyFromMemo(memoId, [todoAction()])),
      );

      // Then
      expect(results.map((result) => result.todos.length)).toEqual([1, 1, 1, 1]);
      expect(await userTodos()).toHaveLength(1);
      expect(await memoExists(memoId)).toBe(false);
    });

    it("다른 사용자의 메모는 MEMO_2001로 거절하고 지우지도 만들지도 않는다", async () => {
      // Given
      const other = createUserRowFixture({
        id: createEntityId(),
        email: "voice-plan-other@example.com",
        userTag: "VOICEP02",
        createdAt: instantFromDate(AT),
        updatedAt: instantFromDate(AT),
      });
      await client.insert(userTable).values(other);
      const memoId = await insertMemo(other.id);

      // When
      const failure = runApplyFromMemo(memoId, [todoAction()]);

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.MEMO_2001,
        details: { memoId },
      });
      expect(await memoExists(memoId)).toBe(true);
      expect(await userTodos()).toHaveLength(0);
    });
  });

  describe("다가오는 할 일", () => {
    it("지난·완료 할 일을 빼고 반복 할 일은 다음 회차 하나만 날짜순으로 준다", async () => {
      // Given
      const row = (title: string, startDate: string, overrides: Record<string, unknown> = {}) => ({
        userId,
        categoryId,
        title,
        startDate: Temporal.PlainDate.from(startDate),
        updatedAt: instantFromDate(AT),
        ...overrides,
      });
      const seriesId = "11111111-1111-4111-8111-111111111111";
      await client.insert(todoTable).values([
        row("지난 할 일", "2027-01-01"),
        row("완료한 할 일", "2027-01-05", { completed: true }),
        row("나중 할 일", "2027-01-20"),
        row("곧 할 일", "2027-01-05"),
        row("진행 중 기간", "2027-01-01", { endDate: Temporal.PlainDate.from("2027-01-10") }),
        row("운동", "2027-01-08", {
          seriesId,
          occurrenceDate: Temporal.PlainDate.from("2027-01-08"),
        }),
        row("운동", "2027-01-06", {
          seriesId,
          occurrenceDate: Temporal.PlainDate.from("2027-01-06"),
        }),
      ]);

      // When
      const upcoming = await todoPlanReader.listUpcoming(UserId.reconstitute(userId), {
        fromDate: Temporal.PlainDate.from("2027-01-04"),
        limit: 3,
      });

      // Then
      expect(
        upcoming.map(({ title, startDate, isRepeating }) => [title, startDate, isRepeating]),
      ).toEqual([
        ["진행 중 기간", "2027-01-01", false],
        ["곧 할 일", "2027-01-05", false],
        ["운동", "2027-01-06", true],
      ]);
    });
  });
});
