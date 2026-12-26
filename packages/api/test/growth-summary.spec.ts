import { describe, expect, it } from "vitest";

import { growthSummaryResponseSchema } from "../src/contracts/admin/v1/index.js";

describe("growthSummaryResponseSchema", () => {
  it("측정을 시작하기 전의 지표는 null로 표현한다", () => {
    // Given
    const response = {
      cohortFrom: "2026-06-26",
      cohortTo: "2026-07-25",
      measurementStartedAt: null,
      totalActiveUsers: 0,
      signups: 2,
      dau: 0,
      wau: 0,
      mau: 0,
      stickiness: 0,
      activation24h: { eligible: 2, achieved: 1, rate: 50 },
      d1: null,
      d7: null,
      d30: null,
      d7RetainedActivatedUsers: null,
    };

    // When
    const result = growthSummaryResponseSchema.parse(response);

    // Then
    expect(result).toEqual(response);
  });
});
