import { describe, expect, it } from "vitest";

import { getDailyCompletionsRangeSchema } from "../src/contracts/daily-completion/v1/index.js";

describe("날짜별 완료를 묻는 기간", () => {
  it.each([
    { range: "하루", startDate: "2026-01-01", endDate: "2026-01-01" },
    { range: "1.19.0 달력의 한 달(42일)", startDate: "2026-08-02", endDate: "2026-09-12" },
    { range: "윤년 한 해(366일)", startDate: "2028-01-01", endDate: "2028-12-31" },
    { range: "양 끝을 넣어 400일", startDate: "2026-01-01", endDate: "2027-02-04" },
  ])("[$range]은 받는다", ({ startDate, endDate }) => {
    // Given
    const query = { startDate, endDate };

    // When
    const result = getDailyCompletionsRangeSchema.safeParse(query);

    // Then
    expect(result.success).toBe(true);
  });

  it("401일은 거절하고 한도를 알려 준다", () => {
    // Given
    const query = { startDate: "2026-01-01", endDate: "2027-02-05" };

    // When
    const result = getDailyCompletionsRangeSchema.safeParse(query);

    // Then
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "한 번에 400일까지 조회할 수 있습니다",
    ]);
  });

  it("뒤집힌 기간은 순서만 알려 준다", () => {
    // Given
    const query = { startDate: "2026-01-02", endDate: "2026-01-01" };

    // When
    const result = getDailyCompletionsRangeSchema.safeParse(query);

    // Then
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "시작 날짜는 종료 날짜보다 이전이어야 합니다",
    ]);
  });
});
