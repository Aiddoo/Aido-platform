import { ErrorCode } from "@aido/api/errors";
import { TODO_LIMITS } from "@aido/api/vocabulary";

import {
  TodoCategoryId,
  TodoCategoryLockKeys,
} from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { InMemoryTodoBatchReceiptRepository } from "#test/doubles/planning/in-memory-todo-batch-receipt.repository";
import { RecordingAfterCommitRegistry } from "#test/doubles/platform/recording-after-commit-registry";
import {
  createPlanningTodo,
  createPlanningTodoFixture,
} from "#test/fixtures/planning/planning-todos.fixture";

import { TODO_BATCH_RECEIPT_RETENTION_DAYS } from "../../domain/todos.constants.js";
import type { TodoBatchLine } from "../ports/todo-lines-stager.port.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import { CreateTodoBatchUseCase } from "./create-todo-batch.use-case.js";
import type { PublishTodoBatchCreatedCommand } from "./publish-todo-batch-created.use-case.js";
import { StageTodoBatchCreationUseCase } from "./stage-todo-batch-creation.use-case.js";
import { StageTodoLinesUseCase } from "./stage-todo-lines.use-case.js";
import { WriteTodoSeriesUseCase } from "./write-todo-series.use-case.js";

const OWN_CATEGORY_ID = 1;
const MISSING_CATEGORY_ID = 999;
const REQUEST_ID = "0b0f6f0e-5a55-4c0e-9b1c-0c5a6f1f2a01";
const OTHER_REQUEST_ID = "0b0f6f0e-5a55-4c0e-9b1c-0c5a6f1f2a02";

function setUp(input: Parameters<typeof createPlanningTodoFixture>[0] = {}) {
  const fixture = createPlanningTodoFixture(input);
  const afterCommit = new RecordingAfterCommitRegistry();
  const published: PublishTodoBatchCreatedCommand[] = [];
  const publishBatchCreated = {
    execute: async (command: PublishTodoBatchCreatedCommand) => {
      published.push(command);
    },
  };
  const useCase = new CreateTodoBatchUseCase({
    ...fixture,
    afterCommit,
    receiptRepository: new InMemoryTodoBatchReceiptRepository(),
    stageLines: new StageTodoLinesUseCase({
      stageBatch: new StageTodoBatchCreationUseCase({ ...fixture, publishBatchCreated }),
      writeSeries: new WriteTodoSeriesUseCase(fixture),
      publishBatchCreated,
    }),
  });
  const create = (lines: readonly TodoBatchLine[], requestId = REQUEST_ID) =>
    useCase.execute({
      userId: UserId.reconstitute(fixture.userId),
      requestId,
      timezone: "Asia/Seoul",
      lines,
    });
  return { fixture, afterCommit, published, create };
}

function line(title: string, overrides: Partial<TodoBatchLine> = {}): TodoBatchLine {
  return {
    title,
    categoryId: TodoCategoryId.reconstitute(OWN_CATEGORY_ID),
    startDate: Temporal.PlainDate.from("2026-05-15"),
    ...overrides,
  };
}

const THREE_DAYS = { frequency: "DAILY", end: { type: "COUNT", count: 3 } } as const;

describe("할 일 한 번에 만들기", () => {
  it("줄 순서대로 만들고 반복 줄은 첫 회차를 준다", async () => {
    // Given
    const { fixture, create } = setUp();

    // When
    const todos = await create([
      line("장보기", {
        priority: "HIGH",
        scheduledTime: "09:30",
        reminderMinutes: [10],
        items: [{ title: "우유" }, { title: "빵" }],
      }),
      line("물 마시기", { repeat: THREE_DAYS }),
      line("회의", { visibility: "PRIVATE" }),
    ]);

    // Then
    expect(todos.map((todo) => todo.title)).toEqual(["장보기", "물 마시기", "회의"]);
    expect(fixture.records.get(todos[0]?.id ?? 0)).toMatchObject({
      priority: "HIGH",
      scheduledLocalTime: "09:30",
      reminderMinutes: [10],
      visibility: "PUBLIC",
    });
    expect(todos[0]?.items.map((item) => item.title)).toEqual(["우유", "빵"]);
    expect(todos[1]?.occurrenceDate).toBe("2026-05-15");
    expect(todos[2]?.visibility).toBe("PRIVATE");
    expect(
      [...fixture.records.values()]
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((record) => record.title),
    ).toEqual(["장보기", "물 마시기", "물 마시기", "물 마시기", "회의"]);
  });

  it("읽기 전에 생성 잠금을 카테고리·순서 차례로 잡고 커밋 뒤 효과는 묶음에 한 번이다", async () => {
    // Given
    const { fixture, afterCommit, published, create } = setUp();

    // When
    await create([line("하나"), line("반복", { repeat: THREE_DAYS }), line("둘")]);
    await afterCommit.runAll();

    // Then
    expect(fixture.mutationLock.acquiredKeys).toEqual([
      [TodoCategoryLockKeys.userCategories(fixture.userId), TodoLockKeys.sortOrder(fixture.userId)],
    ]);
    expect(published).toEqual([{ userId: UserId.reconstitute(fixture.userId), count: 5 }]);
  });

  it("같은 requestId와 본문이면 새로 만들지 않고 처음 만든 할 일의 지금 상태를 준다", async () => {
    // Given
    const { fixture, afterCommit, create } = setUp();
    const lines = [line("하나"), line("둘"), line("셋")];
    const [first, second, third] = await create(lines);
    fixture.records.delete(second?.id ?? 0);

    // When
    const replayed = await create(lines);

    // Then
    expect(replayed.map((todo) => todo.id)).toEqual([first?.id, third?.id]);
    expect(fixture.records.size).toBe(2);
    expect(afterCommit.tasks).toHaveLength(1);
  });

  it("같은 requestId에 다른 본문이면 TODO_0847이고 만들지 않는다", async () => {
    // Given
    const { fixture, create } = setUp();
    await create([line("하나")]);

    // When
    const changed = create([line("하나"), line("둘")]);

    // Then
    await expect(changed).rejects.toMatchObject({ errorCode: ErrorCode.TODO_0847 });
    expect(fixture.records.size).toBe(1);
  });

  it("본문이 같아도 requestId가 다르면 새로 만든다", async () => {
    // Given
    const { fixture, create } = setUp();
    await create([line("하나")]);

    // When
    await create([line("하나")], OTHER_REQUEST_ID);

    // Then
    expect(fixture.records.size).toBe(2);
  });

  it.each([
    [
      "없는 카테고리",
      line("막힘", { categoryId: TodoCategoryId.reconstitute(MISSING_CATEGORY_ID) }),
      ErrorCode.TODO_CATEGORY_0851,
    ],
    [
      "시작일보다 빠른 종료일",
      line("막힘", { endDate: Temporal.PlainDate.from("2026-05-14") }),
      ErrorCode.SYS_0002,
    ],
    [
      "겹친 알림 시간",
      line("막힘", { scheduledTime: "09:00", reminderMinutes: [10, 10] }),
      ErrorCode.SYS_0002,
    ],
    ["없는 시각", line("막힘", { scheduledTime: "25:00" }), ErrorCode.SYS_0002],
    ["빈 항목 제목", line("막힘", { items: [{ title: "" }] }), ErrorCode.SYS_0002],
    [
      "빈 반복 항목 제목",
      line("막힘", { repeat: THREE_DAYS, items: [{ title: "" }] }),
      ErrorCode.SYS_0002,
    ],
    [
      "종료일이 있는 반복",
      line("막힘", { endDate: Temporal.PlainDate.from("2026-05-16"), repeat: THREE_DAYS }),
      ErrorCode.TODO_0845,
    ],
    [
      "없는 카테고리의 반복",
      line("막힘", {
        categoryId: TodoCategoryId.reconstitute(MISSING_CATEGORY_ID),
        repeat: THREE_DAYS,
      }),
      ErrorCode.TODO_CATEGORY_0851,
    ],
  ])("막힌 줄의 위치와 코드를 TODO_0848로 알린다: %s", async (_name, blocked, code) => {
    // Given
    const { afterCommit, create } = setUp();

    // When
    const creating = create([line("하나"), line("반복", { repeat: THREE_DAYS }), blocked]);

    // Then
    await expect(creating).rejects.toMatchObject({
      errorCode: ErrorCode.TODO_0848,
      details: { index: 2, code },
    });
    expect(afterCommit.tasks).toEqual([]);
  });

  it("진행 중인 반복이 30개면 묶음에서 막힌 반복 줄의 코드는 TODO_0842다", async () => {
    // Given
    const { fixture, afterCommit, create } = setUp();
    fixture.todoSeriesRepository.countActiveByUserId = async () => 30;

    // When
    const creating = create([line("하나"), line("반복", { repeat: THREE_DAYS })]);

    // Then
    await expect(creating).rejects.toMatchObject({
      errorCode: ErrorCode.TODO_0848,
      details: { index: 1, code: ErrorCode.TODO_0842 },
    });
    expect(afterCommit.tasks).toEqual([]);
  });

  it("앞 줄이 채운 자리까지 세어 한도를 넘는 첫 줄을 알린다", async () => {
    // Given
    const { create } = setUp({
      todos: Array.from({ length: TODO_LIMITS.MAX_PER_CATEGORY - 2 }, (_, index) =>
        createPlanningTodo("planning-user", index + 1),
      ),
    });

    // When
    const creating = create([
      line("하나"),
      line("반복", { repeat: { frequency: "DAILY", end: { type: "NEVER" } } }),
      line("넘침"),
      line("더 넘침"),
    ]);

    // Then
    await expect(creating).rejects.toMatchObject({
      errorCode: ErrorCode.TODO_0848,
      details: { index: 2, code: ErrorCode.TODO_0811 },
    });
  });

  it("보관 기한이 지난 접수는 새 묶음을 만들 때 지워 같은 requestId를 새 묶음으로 본다", async () => {
    // Given
    const { fixture, create } = setUp();
    await create([line("하나")]);
    fixture.clock.advanceBy({ hours: 24 * TODO_BATCH_RECEIPT_RETENTION_DAYS + 1 });
    await create([line("둘")], OTHER_REQUEST_ID);

    // When
    const reused = await create([line("셋")]);

    // Then
    expect(reused.map((todo) => todo.title)).toEqual(["셋"]);
  });
});
