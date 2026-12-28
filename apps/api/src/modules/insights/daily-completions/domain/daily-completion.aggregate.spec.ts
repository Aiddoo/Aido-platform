import { ErrorCode } from "@aido/api/errors";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import {
  createCategoryCompletionFixture,
  createDailyCompletionFixture,
} from "#test/fixtures/insights/daily-completion.fixture";

describe("DailyCompletion", () => {
  it("집계에 쓴 카테고리가 바뀌어도 그날의 색과 완료 수는 함께 유지된다", () => {
    // Given
    const category = { ...createCategoryCompletionFixture() };
    const completion = createDailyCompletionFixture({ categoryBreakdown: [category] });

    // When
    category.color = "#654321";
    category.completedTodos = 0;

    // Then
    expect(completion.toPrimitives()).toMatchObject({
      totalTodos: 3,
      completedTodos: 3,
      categoryColors: ["#123456"],
      categoryBreakdown: [{ categoryId: 1, color: "#123456", totalTodos: 3, completedTodos: 3 }],
    });
  });

  it("하루 합계가 맞아도 한 카테고리에서 전체보다 많이 완료하면 거절한다", () => {
    // Given
    const categoryBreakdown = [
      createCategoryCompletionFixture({ totalTodos: 1, completedTodos: 2 }),
      createCategoryCompletionFixture({
        categoryId: TodoCategoryId.reconstitute(2),
        totalTodos: 1,
        completedTodos: 0,
      }),
    ];

    // When
    const create = () => createDailyCompletionFixture({ categoryBreakdown });

    // Then
    expect(create).toThrow(
      expect.objectContaining({
        errorCode: ErrorCode.SYS_0002,
        details: { field: "completedTodos", completedTodos: 2, totalTodos: 1 },
      }),
    );
  });
});
