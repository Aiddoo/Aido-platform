import { describe, expect, it } from "vitest";

import { suggestionActionSchema } from "../src/contracts/ai/v1/index.js";

describe("suggestionActionSchema", () => {
  it.each([
    ["둘 다 생략", {}, true],
    ["종료 날짜만", { endDate: "2026-12-26" }, true],
    ["끝없는 반복만", { repeatEnd: "NEVER" }, true],
    ["끝없는 반복과 종료 날짜", { repeatEnd: "NEVER", endDate: "2026-12-26" }, false],
    ["모르는 끝", { repeatEnd: "COUNT" }, false],
  ])("%s의 검사 결과를 돌려준다", (_name, end, expected) => {
    // When
    const result = suggestionActionSchema.safeParse({ action: "accept", categoryId: 1, ...end });

    // Then
    expect(result.success).toBe(expected);
  });
});
