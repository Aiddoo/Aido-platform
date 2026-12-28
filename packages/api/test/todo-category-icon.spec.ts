import { describe, expect, it } from "vitest";

import {
  createTodoCategorySchema,
  todoCategorySummarySchema,
  updateTodoCategorySchema,
} from "../src/contracts/todo-category/v1/index.js";

describe("카테고리 그림 계약", () => {
  it.each([
    { title: "그림만 바꾸는 요청", change: { icon: "paw" } },
    { title: "그림만 지우는 요청", change: { icon: null } },
    { title: "그림을 모르는 출시 앱의 이름 바꾸기", change: { name: "운동" } },
  ])("[$title]을 보낸 칸 그대로 받는다", ({ change }) => {
    // When
    const result = updateTodoCategorySchema.parse(change);

    // Then
    expect(result).toEqual(change);
  });

  it.each([
    { title: "바꿀 것이 없는 요청", change: {} },
    { title: "목록에 없는 그림", change: { icon: "dog" } },
  ])("[$title]은 거절한다", ({ change }) => {
    // When
    const result = updateTodoCategorySchema.safeParse(change);

    // Then
    expect(result.success).toBe(false);
  });

  it("만들 때 그림은 생략할 수 있지만 null은 받지 않는다", () => {
    // Given
    const category = { name: "운동", color: "#00FF00" };

    // When
    const omitted = createTodoCategorySchema.safeParse(category);
    const empty = createTodoCategorySchema.safeParse({ ...category, icon: null });

    // Then
    expect(omitted.success).toBe(true);
    expect(empty.success).toBe(false);
  });

  it("앱이 모르는 새 그림이 오면 그림을 고르지 않은 카테고리로 읽는다", () => {
    // Given
    const response = { id: 1, name: "운동", color: "#00FF00", icon: "future_icon", sortOrder: 0 };

    // When
    const category = todoCategorySummarySchema.parse(response);

    // Then
    expect(category.icon).toBeNull();
  });
});
