import { calculateWeeklyBadgeRemaining, weeklyAchievementBadge } from "../src/vocabulary/index.js";

describe("weeklyAchievementBadge", () => {
  it.each([
    { name: "모두 끝낸 주", completed: 10, total: 10, expected: "perfect" },
    { name: "반올림하면 100%여도 하나 남은 주", completed: 199, total: 200, expected: "almost" },
    { name: "딱 90%인 주", completed: 9, total: 10, expected: "almost" },
    { name: "반올림해 90%가 되는 주", completed: 179, total: 199, expected: "almost" },
    { name: "반올림해도 89%인 주", completed: 17, total: 19, expected: "completed" },
    { name: "하나도 끝내지 않은 주", completed: 0, total: 5, expected: "completed" },
    { name: "할 일이 없는 주", completed: 0, total: 0, expected: "completed" },
  ])("$name($completed/$total)은 [$expected]다", ({ completed, total, expected }) => {
    // When
    const badge = weeklyAchievementBadge(completed, total);

    // Then
    expect(badge).toBe(expected);
  });
});

describe("calculateWeeklyBadgeRemaining", () => {
  it.each([
    { name: "아직 먼 주", completed: 16, total: 24, almost: 6, perfect: 8 },
    { name: "하나도 끝내지 않은 주", completed: 0, total: 10, almost: 9, perfect: 10 },
    { name: "반올림해 90%가 되기 하나 전인 주", completed: 76, total: 86, almost: 1, perfect: 10 },
    { name: "반올림해 90%가 된 주", completed: 77, total: 86, almost: 0, perfect: 9 },
    { name: "반올림하면 100%여도 하나 남은 주", completed: 199, total: 200, almost: 0, perfect: 1 },
    { name: "모두 끝낸 주", completed: 10, total: 10, almost: 0, perfect: 0 },
    {
      name: "하나를 남기고 90%가 되는 가장 작은 주",
      completed: 8,
      total: 10,
      almost: 1,
      perfect: 2,
    },
    { name: "모두 끝내야만 90%가 되는 주", completed: 8, total: 9, almost: null, perfect: 1 },
    { name: "할 일이 없는 주", completed: 0, total: 0, almost: null, perfect: null },
  ])(
    "$name($completed/$total)은 almost까지 [$almost]개, perfect까지 [$perfect]개다",
    ({ completed, total, almost, perfect }) => {
      // When
      const remaining = calculateWeeklyBadgeRemaining({
        completedTodos: completed,
        totalTodos: total,
      });

      // Then
      expect(remaining).toEqual({ almost, perfect });
    },
  );
});
