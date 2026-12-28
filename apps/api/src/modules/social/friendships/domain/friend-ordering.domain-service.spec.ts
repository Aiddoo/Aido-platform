import { nextFriendSortOrder } from "./friend-ordering.domain-service.js";

describe("nextFriendSortOrder", () => {
  it.each([
    { maxSortOrder: null, expected: 0 },
    { maxSortOrder: 4, expected: 5 },
  ])("새 친구는 최대 순서 $maxSortOrder 다음 [$expected]에 둔다", ({ maxSortOrder, expected }) => {
    // When
    const sortOrder = nextFriendSortOrder(maxSortOrder);

    // Then
    expect(sortOrder).toBe(expected);
  });
});
