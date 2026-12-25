import { resolveWinbackStage } from "./winback-stage.domain-service.js";

describe("resolveWinbackStage — 쉬는 사람에게 권유하는 단계", () => {
  it.each([
    [13, null],
    [14, "day14"],
    [29, "day14"],
    [30, "day30"],
    [31, null],
  ])("마지막 활동 뒤 %i일이면 %s다", (daysSinceLastUse, expected) => {
    // When
    const stage = resolveWinbackStage(daysSinceLastUse);

    // Then
    expect(stage).toBe(expected);
  });
});
