import { TodoCategoryCapacity } from "./todo-category-capacity.vo.js";

describe("카테고리에 남은 자리", () => {
  it.each([
    { activeCount: 0, remaining: 3, full: false },
    { activeCount: 2, remaining: 1, full: false },
    { activeCount: 3, remaining: 0, full: true },
    { activeCount: 4, remaining: 0, full: true },
  ])(
    "한도가 3이고 활성 할 일이 [$activeCount]개면 [$remaining]개를 더 넣을 수 있다",
    ({ activeCount, remaining, full }) => {
      // Given
      const limit = 3;

      // When
      const capacity = TodoCategoryCapacity.create(activeCount, limit);

      // Then
      expect(capacity.value).toBe(remaining);
      expect(capacity.isFull()).toBe(full);
    },
  );
});
