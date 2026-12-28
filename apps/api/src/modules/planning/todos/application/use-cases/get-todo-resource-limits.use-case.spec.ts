import { TODO_LIMITS } from "@aido/api/vocabulary";

import {
  createPlanningTodoFixture,
  createPlanningTodo,
  PLANNING_INSTANT,
} from "#test/fixtures/planning/planning-todos.fixture";

import { GetTodoResourceLimitsUseCase } from "./get-todo-resource-limits.use-case.js";

describe("할 일 리소스 한도 조회", () => {
  let fixture: ReturnType<typeof createPlanningTodoFixture>;
  let useCase: GetTodoResourceLimitsUseCase;
  beforeEach(() => {
    fixture = createPlanningTodoFixture({ todos: [createPlanningTodo()] });
    useCase = new GetTodoResourceLimitsUseCase(fixture);
  });
  it("카테고리마다 본인의 미완료만 세고 같은 선택은 한 번만 반환한다", async () => {
    // Given
    fixture.records.set(2, {
      ...createPlanningTodo(fixture.userId, 2),
      completed: true,
      completedAt: PLANNING_INSTANT,
    });
    fixture.records.set(3, createPlanningTodo("other-user", 3));

    // When
    const result = await useCase.execute({ userId: fixture.userId, categoryIds: [1, 2, 1] });

    // Then
    expect(result).toEqual({
      maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY,
      categories: [
        { categoryId: 1, activeCount: 1, remainingCount: TODO_LIMITS.MAX_PER_CATEGORY - 1 },
        { categoryId: 2, activeCount: 0, remainingCount: TODO_LIMITS.MAX_PER_CATEGORY },
      ],
    });
  });
  it("카테고리를 생략하면 공통 최대 한도만 반환한다", async () => {
    // Given
    const userId = fixture.userId;

    // When
    const result = await useCase.execute({ userId, categoryIds: [] });

    // Then
    expect(result).toEqual({ maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY, categories: [] });
  });
});
