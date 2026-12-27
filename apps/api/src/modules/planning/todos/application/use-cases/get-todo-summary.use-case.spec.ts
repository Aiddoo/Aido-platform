import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  createPlanningTodoFixture,
  createPlanningTodo,
} from "#test/fixtures/planning/planning-todos.fixture";

import { GetTodoSummaryUseCase } from "./get-todo-summary.use-case.js";

describe("오늘의 할 일 요약", () => {
  let fixture: ReturnType<typeof createPlanningTodoFixture>;
  let useCase: GetTodoSummaryUseCase;
  beforeEach(() => {
    fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });
    useCase = new GetTodoSummaryUseCase(fixture);
  });

  it("통계와 가벼운 상위 목록과 스트릭을 함께 반환한다", async () => {
    // Given
    fixture.todoReadRepository.dayStats = { total: 5, completed: 3 };
    fixture.todoReadRepository.topTodos = [
      {
        id: 2,
        title: "미완료",
        completed: false,
        categoryColor: "#FFB3B3",
        scheduledLocalTime: "15:00",
      },
      {
        id: 1,
        title: "완료",
        completed: true,
        categoryColor: "#FFB3B3",
        scheduledLocalTime: null,
      },
    ];
    fixture.streakContext.currentStreak = 12;
    fixture.streakContext.lastCompletedDate = Temporal.PlainDate.from("2026-05-14");
    // When
    const result = await useCase.execute({
      userId: fixture.userId,
      today: Temporal.PlainDate.from("2026-05-15"),
      sort: "SCHEDULED_TIME",
    });
    // Then
    expect(result).toEqual({
      date: "2026-05-15",
      totalTodos: 5,
      completedTodos: 3,
      completionRate: 60,
      isComplete: false,
      currentStreak: 12,
      topTodos: fixture.todoReadRepository.topTodos,
    });
    expect(fixture.todoReadRepository.topTodosQueries).toEqual([
      {
        userId: UserId.reconstitute(fixture.userId),
        today: Temporal.PlainDate.from("2026-05-15"),
        sort: "SCHEDULED_TIME",
        limit: 10,
      },
    ]);
  });
  it.each([
    { name: "빈 목록", total: 0, completed: 0, rate: 0, complete: false },
    { name: "전체 완료", total: 4, completed: 4, rate: 100, complete: true },
    { name: "반올림", total: 3, completed: 1, rate: 33, complete: false },
  ])("$name 통계의 완료율과 완료 여부를 계산한다", async ({ total, completed, rate, complete }) => {
    // Given
    fixture.todoReadRepository.dayStats = { total, completed };
    // When
    const result = await useCase.execute({
      userId: fixture.userId,
      today: Temporal.PlainDate.from("2026-05-15"),
      sort: "CATEGORY",
    });
    // Then
    expect(result).toMatchObject({
      totalTodos: total,
      completedTodos: completed,
      completionRate: rate,
      isComplete: complete,
    });
  });
  it("오늘 전체 완료 직후 스트릭 쓰기가 늦어도 어제 값에서 하루를 더한다", async () => {
    // Given
    fixture.todoReadRepository.dayStats = { total: 3, completed: 3 };
    fixture.streakContext.currentStreak = 5;
    fixture.streakContext.lastCompletedDate = Temporal.PlainDate.from("2026-05-14");
    // When
    const result = await useCase.execute({
      userId: fixture.userId,
      today: Temporal.PlainDate.from("2026-05-15"),
      sort: "CATEGORY",
    });
    // Then
    expect(result.currentStreak).toBe(6);
  });
  it("내일 요약을 요청하면 그 날짜의 통계와 자정 시점의 스트릭을 반환한다", async () => {
    // Given
    // 오늘 전체 완료로 스트릭이 이어진 상태
    fixture.todoReadRepository.dayStats = { total: 2, completed: 0 };
    fixture.streakContext.currentStreak = 6;
    fixture.streakContext.lastCompletedDate = Temporal.PlainDate.from("2026-05-15");
    // When
    const result = await useCase.execute({
      userId: fixture.userId,
      today: Temporal.PlainDate.from("2026-05-15"),
      requestedDate: Temporal.PlainDate.from("2026-05-16"),
      sort: "CATEGORY",
    });
    // Then
    expect(result).toMatchObject({ date: "2026-05-16", totalTodos: 2, currentStreak: 6 });
    expect(fixture.todoReadRepository.dayStatsQueries).toEqual([
      { userId: UserId.reconstitute(fixture.userId), day: Temporal.PlainDate.from("2026-05-16") },
    ]);
  });
});
