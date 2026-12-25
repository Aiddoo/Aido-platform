import { describe, expect, it } from "vitest";

import { createTodoBatchSchema, searchTodosQuerySchema } from "../src/contracts/todo/v1/index.js";
import { ErrorCode } from "../src/errors/errors.js";
import { toPublicErrorDetails } from "../src/errors/public-details.js";
import { TODO_BATCH_LIMITS, TODO_SEARCH_LIMITS } from "../src/vocabulary/todo.constants.js";

const REQUEST_ID = "0193a5f0-7c1e-7000-8000-000000000001";
const LINE = { title: "우유 사기", categoryId: 1, startDate: "2026-12-23" };

describe("searchTodosQuerySchema", () => {
  it("검색어의 앞뒤 공백을 지우고 쪽 크기와 순서의 기본값을 채운다", () => {
    // When
    const query = searchTodosQuerySchema.parse({ q: "  우유 ", cursor: "42" });

    // Then
    expect(query).toEqual({ q: "우유", cursor: 42, size: 20, sort: "LATEST" });
  });

  it.each([
    ["공백뿐인 검색어", "   ", false],
    ["가장 긴 검색어", "가".repeat(TODO_SEARCH_LIMITS.TERM_MAX_LENGTH), true],
    ["한 자 넘은 검색어", "가".repeat(TODO_SEARCH_LIMITS.TERM_MAX_LENGTH + 1), false],
    ["NUL이 섞인 검색어", "우\u0000유", false],
  ])("%s의 검사 결과를 돌려준다", (_name, q, expected) => {
    // When
    const result = searchTodosQuerySchema.safeParse({ q });

    // Then
    expect(result.success).toBe(expected);
  });
});

describe("createTodoBatchSchema", () => {
  it("한 줄은 할 일 생성과 같은 기본값을 채운다", () => {
    // When
    const batch = createTodoBatchSchema.parse({ requestId: REQUEST_ID, todos: [LINE] });

    // Then
    expect(batch.todos).toEqual([{ ...LINE, isAllDay: true, visibility: "PUBLIC" }]);
  });

  it.each([
    ["빈 묶음", 0, false],
    ["가장 큰 묶음", TODO_BATCH_LIMITS.MAX_TODOS, true],
    ["한 줄 넘은 묶음", TODO_BATCH_LIMITS.MAX_TODOS + 1, false],
  ])("%s의 검사 결과를 돌려준다", (_name, count, expected) => {
    // Given
    const todos = Array.from({ length: count }, () => LINE);

    // When
    const result = createTodoBatchSchema.safeParse({ requestId: REQUEST_ID, todos });

    // Then
    expect(result.success).toBe(expected);
  });

  it("막힌 줄의 위치와 코드만 공개한다", () => {
    // Given
    const details = { index: 2, code: ErrorCode.TODO_0811, title: "우유 사기" };

    // When
    const publicDetails = toPublicErrorDetails(ErrorCode.TODO_0848, details);

    // Then
    expect(publicDetails).toEqual({ index: 2, code: ErrorCode.TODO_0811 });
  });
});
