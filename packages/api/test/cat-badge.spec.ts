import { catBadgeListResponseSchema } from "../src/contracts/cat-badge/v1/index.js";

describe("catBadgeListResponseSchema", () => {
  it("앱이 모르는 고양이와 기준은 UNKNOWN으로 읽고 나머지 배지는 그대로 둔다", () => {
    // Given
    const known = {
      id: "siamese",
      goalType: "PERFECT_WEEKS",
      targetCount: 30,
      currentCount: 3,
      achievedAt: null,
    };
    const body = {
      items: [known, { ...known, id: "calico" }, { ...known, goalType: "INVITED_FRIENDS" }],
    };

    // When
    const { items } = catBadgeListResponseSchema.parse(body);

    // Then
    expect(items).toEqual([known, { ...known, id: "UNKNOWN" }, { ...known, goalType: "UNKNOWN" }]);
  });
});
