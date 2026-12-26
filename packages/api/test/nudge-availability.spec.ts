import { nudgeAvailabilitySchema } from "../src/contracts/nudge/v1/index.js";

describe("nudgeAvailabilitySchema", () => {
  it("뒤에 추가된 상태를 받으면 UNAVAILABLE로 읽어 목록을 버리지 않는다", () => {
    // Given
    const response = { state: "PAUSED", availableAt: null };

    // When
    const parsed = nudgeAvailabilitySchema.parse(response);

    // Then
    expect(parsed).toEqual({ state: "UNAVAILABLE", availableAt: null });
  });
});
