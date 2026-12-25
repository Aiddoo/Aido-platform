import type { Todo as TodoResponse } from "@aido/api/contracts/todo/v1";
import { omit } from "es-toolkit";

import {
  TodoCategory,
  type TodoCategoryPrimitives,
} from "#api/modules/planning/todo-categories/domain/todo-category.aggregate";
import { TODO_FIXTURE_NOW, TODO_FIXTURE_USER_ID } from "#test/fixtures/planning/todo.fixture";

export function createTodoCategoryFixture(
  overrides: Partial<TodoCategoryPrimitives> = {},
): TodoCategory {
  return TodoCategory.reconstitute({
    id: 1,
    userId: TODO_FIXTURE_USER_ID,
    name: "업무",
    color: "#FFB3B3",
    icon: null,
    sortOrder: 0,
    createdAt: TODO_FIXTURE_NOW,
    updatedAt: TODO_FIXTURE_NOW,
    ...overrides,
  });
}

// 할 일이 품는 카테고리다. 칸이 늘면 위 기본값 한 줄을 따라온다
export function createTodoCategorySummaryFixture(
  overrides: Partial<TodoResponse["category"]> = {},
): TodoResponse["category"] {
  return omit(createTodoCategoryFixture(overrides).toPrimitives(), [
    "userId",
    "createdAt",
    "updatedAt",
  ]);
}
