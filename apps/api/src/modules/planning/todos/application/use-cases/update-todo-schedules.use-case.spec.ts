import { ErrorCode } from "@aido/api/errors";

import {
  createPlanningTodo,
  createPlanningTodoFixture,
  PLANNING_INSTANT,
  snapshotTodoRecord,
} from "#test/fixtures/planning/planning-todos.fixture";
import { createTodoItemFixture } from "#test/fixtures/planning/todo.fixture";

import { TodoLockKeys } from "../todos.lock-keys.js";
import {
  UpdateTodoSchedulesUseCase,
  type TodoScheduleChange,
} from "./update-todo-schedules.use-case.js";

const OWNER = "planning-user";
const LATER = PLANNING_INSTANT.add({ hours: 1 });
const TOMORROW = Temporal.PlainDate.from("2026-05-16");

function createChange(overrides: Partial<TodoScheduleChange> = {}): TodoScheduleChange {
  return { todoId: 1, startDate: TOMORROW, endDate: null, scheduledTime: null, ...overrides };
}

function setUp(todos = [createPlanningTodo(OWNER, 1), createPlanningTodo(OWNER, 2)]) {
  const fixture = createPlanningTodoFixture({ userId: OWNER, todos, now: LATER });
  return { fixture, useCase: new UpdateTodoSchedulesUseCase(fixture) };
}

describe("할 일 여러 개 일정 수정", () => {
  it("요청한 순서로 옮긴 할 일을 답하고 할 일마다 일정이 바뀐 사실을 알린다", async () => {
    // Given
    const { fixture, useCase } = setUp();

    // When
    const result = await useCase.execute({
      userId: OWNER,
      changes: [createChange({ todoId: 2 }), createChange({ todoId: 1 })],
      timezone: "Asia/Seoul",
    });

    // Then
    expect(result).toEqual({ movedTodoIds: [2, 1], skipped: [] });
    expect(fixture.records.get(1)?.startDate).toEqual(TOMORROW);
    expect(fixture.records.get(2)?.startDate).toEqual(TOMORROW);
    expect(fixture.eventPublisher.publishedEvents.map(({ eventName }) => eventName)).toEqual([
      "planning.todo.rescheduled",
      "planning.todo.rescheduled",
    ]);
  });

  it("남의 할 일과 지운 할 일은 같은 까닭으로 건너뛰고 나머지는 옮긴다", async () => {
    // Given
    const { fixture, useCase } = setUp([
      createPlanningTodo(OWNER, 1),
      createPlanningTodo("other-user", 2),
    ]);
    const others = snapshotTodoRecord(fixture.records.get(2));

    // When
    const result = await useCase.execute({
      userId: OWNER,
      changes: [
        createChange({ todoId: 999 }),
        createChange({ todoId: 2 }),
        createChange({ todoId: 1 }),
      ],
      timezone: "Asia/Seoul",
    });

    // Then
    expect(result).toEqual({
      movedTodoIds: [1],
      skipped: [
        { todoId: 999, code: ErrorCode.TODO_0801 },
        { todoId: 2, code: ErrorCode.TODO_0801 },
      ],
    });
    expect(fixture.records.get(2)).toEqual(others);
  });

  it("이미 그 일정인 할 일은 옮긴 것으로 답하고 고치지도 알리지도 않는다", async () => {
    // Given
    const { fixture, useCase } = setUp();
    const input = { userId: OWNER, changes: [createChange()], timezone: "Asia/Seoul" };
    const first = await useCase.execute(input);
    const saved = snapshotTodoRecord(fixture.records.get(1));
    fixture.eventPublisher.publishedEvents.length = 0;

    // When
    const again = await useCase.execute(input);

    // Then
    expect(again).toEqual(first);
    expect(fixture.records.get(1)).toEqual(saved);
    expect(fixture.eventPublisher.publishedEvents).toEqual([]);
  });

  it("반복 할 일은 그 회차만 옮기고 원래 회차 날짜와 반복은 그대로 둔다", async () => {
    // Given
    const occurrenceDate = Temporal.PlainDate.from("2026-05-15");
    const occurrence = { seriesId: "series-1", occurrenceDate };
    const { fixture, useCase } = setUp([
      { ...createPlanningTodo(OWNER, 1), ...occurrence },
      {
        ...createPlanningTodo(OWNER, 2),
        ...occurrence,
        occurrenceDate: occurrenceDate.add({ days: 7 }),
      },
    ]);
    const next = snapshotTodoRecord(fixture.records.get(2));

    // When
    await useCase.execute({ userId: OWNER, changes: [createChange()], timezone: "Asia/Seoul" });

    // Then
    expect(fixture.records.get(1)).toMatchObject({ ...occurrence, startDate: TOMORROW });
    expect(fixture.records.get(2)).toEqual(next);
  });

  it("하위 항목의 진행과 알림 설정은 그대로 둔다", async () => {
    // Given
    const items = [createTodoItemFixture({ completed: true })];
    const { fixture, useCase } = setUp([
      { ...createPlanningTodo(OWNER, 1), items, reminderMinutes: [30] },
    ]);

    // When
    await useCase.execute({
      userId: OWNER,
      changes: [createChange({ scheduledTime: "09:30" })],
      timezone: "Asia/Seoul",
    });

    // Then
    expect(fixture.records.get(1)).toMatchObject({ items, reminderMinutes: [30] });
  });

  it("시각 있는 할 일의 알림은 한 묶음으로 새 시각에 잡고, 종일과 끝낸 할 일의 알림은 지운다", async () => {
    // Given
    const { fixture, useCase } = setUp([
      createPlanningTodo(OWNER, 1),
      createPlanningTodo(OWNER, 2),
      createPlanningTodo(OWNER, 3),
      { ...createPlanningTodo(OWNER, 4), completed: true, completedAt: PLANNING_INSTANT },
    ]);

    // When
    await useCase.execute({
      userId: OWNER,
      changes: [
        createChange({ todoId: 1, scheduledTime: "09:30" }),
        createChange({ todoId: 2, scheduledTime: "18:00" }),
        createChange({ todoId: 3 }),
        createChange({ todoId: 4, scheduledTime: "09:30" }),
      ],
      timezone: "Asia/Seoul",
    });

    // Then
    expect(fixture.todoReminder.scheduled).toEqual([
      { todoId: 1, userId: OWNER, scheduledTime: Temporal.Instant.from("2026-05-16T00:30:00Z") },
      { todoId: 2, userId: OWNER, scheduledTime: Temporal.Instant.from("2026-05-16T09:00:00Z") },
    ]);
    expect(fixture.todoReminder.scheduleBatches).toEqual([[1, 2]]);
    expect(fixture.todoReminder.cancelled).toEqual([3, 4]);
  });

  it.each([
    { label: "서울", timezone: "Asia/Seoul", scheduledTime: "2026-05-16T00:30:00Z" },
    {
      label: "로스앤젤레스",
      timezone: "America/Los_Angeles",
      scheduledTime: "2026-05-16T16:30:00Z",
    },
    {
      label: "시간대를 보내지 않으면 저장된 서울",
      timezone: undefined,
      scheduledTime: "2026-05-16T00:30:00Z",
    },
  ])("$label 09:30으로 알림 순간을 만든다", async ({ timezone, scheduledTime }) => {
    // Given
    const { fixture, useCase } = setUp();

    // When
    await useCase.execute({
      userId: OWNER,
      changes: [createChange({ scheduledTime: "09:30" })],
      timezone,
    });

    // Then
    expect(fixture.records.get(1)).toMatchObject({
      scheduledLocalTime: "09:30",
      scheduledTime: Temporal.Instant.from(scheduledTime),
      isAllDay: false,
    });
  });

  it("종료일이 시작일보다 앞선 할 일이 하나라도 있으면 하나도 옮기지 않는다", async () => {
    // Given
    const { fixture, useCase } = setUp();
    const before = snapshotTodoRecord(fixture.records.get(1));

    // When
    const moving = useCase.execute({
      userId: OWNER,
      changes: [
        createChange({ todoId: 1 }),
        createChange({ todoId: 2, endDate: TOMORROW.subtract({ days: 1 }) }),
      ],
      timezone: "Asia/Seoul",
    });

    // Then
    await expect(moving).rejects.toMatchObject({ errorCode: ErrorCode.SYS_0002 });
    expect(fixture.records.get(1)).toEqual(before);
  });

  it("사용자 순서 잠금과 할 일마다의 잠금을 한 번에 잡는다", async () => {
    // Given
    const { fixture, useCase } = setUp();

    // When
    await useCase.execute({
      userId: OWNER,
      changes: [createChange({ todoId: 2 }), createChange({ todoId: 1 })],
      timezone: "Asia/Seoul",
    });

    // Then
    expect(fixture.mutationLock.acquiredKeys).toEqual([
      [TodoLockKeys.sortOrder(OWNER), TodoLockKeys.todo(2), TodoLockKeys.todo(1)],
    ]);
  });
});
