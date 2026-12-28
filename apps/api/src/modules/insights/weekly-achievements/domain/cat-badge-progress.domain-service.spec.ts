import type { CatBadgeGoalType } from "@aido/api/vocabulary";

import { createWeeklyAchievementFixture } from "#test/fixtures/insights/weekly-achievement.fixture";

import { computeCatBadgeProgress, hasNewCatBadge } from "./cat-badge-progress.domain-service.js";
import { IsoWeek } from "./iso-week.vo.js";
import type { WeeklyAchievement } from "./weekly-achievement.aggregate.js";
import { summarizeWeeklyAchievements } from "./weekly-achievement.domain-service.js";
import { CAT_BADGE_GOALS } from "./weekly-achievements.constants.js";

const FIRST_MONDAY = Temporal.PlainDate.from("2024-01-01");

/** 주마다 할 일 10개 중 끝낸 수. 적지 않은 주는 기록이 없는 주다 */
type CompletedTodosByWeek = Readonly<Record<`${number}-W${number}`, number>>;

function createAchievements(completedTodosByWeek: CompletedTodosByWeek): WeeklyAchievement[] {
  return Object.entries(completedTodosByWeek).map(([weekKey, completedTodos], index) => {
    const [year, week] = weekKey.split("-W").map(Number);
    return createWeeklyAchievementFixture({
      id: index + 1,
      year,
      week,
      totalTodos: 10,
      completedTodos,
    });
  });
}

/** 첫 주부터 weekIndex만큼 지난 주 */
function getWeekAt(weekIndex: number): { year: number | undefined; week: number | undefined } {
  const monday = FIRST_MONDAY.add({ weeks: weekIndex });
  return { year: monday.yearOfWeek, week: monday.weekOfYear };
}

/** 주마다 할 일 하나를 끝낸 기록. 네 기준이 모두 weekCount가 되어 어느 고양이든 같은 표로 본다 */
function createWeeksWithOneCompletedTodo(weekCount: number): WeeklyAchievement[] {
  return Array.from({ length: weekCount }, (_, weekIndex) =>
    createWeeklyAchievementFixture({
      id: weekIndex + 1,
      ...getWeekAt(weekIndex),
      totalTodos: 1,
      completedTodos: 1,
    }),
  );
}

function computeProgress(
  goal: { goalType: CatBadgeGoalType; targetCount: number },
  achievements: readonly WeeklyAchievement[],
) {
  return computeCatBadgeProgress({ goals: [{ id: "default", ...goal }], achievements }).map(
    ({ currentCount, achievedWeek }) => ({
      currentCount,
      achievedWeek: achievedWeek == null ? null : `${achievedWeek.year}-W${achievedWeek.week}`,
    }),
  )[0];
}

describe("computeCatBadgeProgress", () => {
  describe.each(CAT_BADGE_GOALS)("$id: $goalType $targetCount", (goal) => {
    const reachedWeek = getWeekAt(goal.targetCount - 1);

    it("기록이 없으면 0이고 아직 만나지 못한다", () => {
      // When
      const [progress] = computeCatBadgeProgress({ goals: [goal], achievements: [] });

      // Then
      expect(progress).toEqual({ ...goal, currentCount: 0, achievedWeek: null });
    });

    it("목표에 하나 모자라면 아직 만나지 못한다", () => {
      // Given
      const achievements = createWeeksWithOneCompletedTodo(goal.targetCount - 1);

      // When
      const [progress] = computeCatBadgeProgress({ goals: [goal], achievements });

      // Then
      expect(progress).toEqual({
        ...goal,
        currentCount: goal.targetCount - 1,
        achievedWeek: null,
      });
    });

    it("목표를 딱 채운 주에 만난다", () => {
      // Given
      const achievements = createWeeksWithOneCompletedTodo(goal.targetCount);

      // When
      const [progress] = computeCatBadgeProgress({ goals: [goal], achievements });

      // Then
      expect(progress?.currentCount).toBe(goal.targetCount);
      expect(progress?.achievedWeek).toMatchObject(reachedWeek);
    });

    it("목표를 넘기면 센 수만 늘고 만난 주는 처음 채운 주다", () => {
      // Given
      const achievements = createWeeksWithOneCompletedTodo(goal.targetCount + 1);

      // When
      const [progress] = computeCatBadgeProgress({ goals: [goal], achievements });

      // Then
      expect(progress?.currentCount).toBe(goal.targetCount + 1);
      expect(progress?.achievedWeek).toMatchObject(reachedWeek);
    });

    it("만난 뒤 한 주를 쉬고 하나도 끝내지 못한 주가 와도 다시 잠기지 않는다", () => {
      // Given
      const weekAfterBreak = createWeeklyAchievementFixture({
        id: goal.targetCount + 1,
        ...getWeekAt(goal.targetCount + 1),
        totalTodos: 1,
        completedTodos: 0,
      });
      const achievements = [...createWeeksWithOneCompletedTodo(goal.targetCount), weekAfterBreak];

      // When
      const [progress] = computeCatBadgeProgress({ goals: [goal], achievements });

      // Then
      expect(progress?.achievedWeek).toMatchObject(reachedWeek);
    });
  });

  it.each<{
    goalType: CatBadgeGoalType;
    name: string;
    completedTodosByWeek: CompletedTodosByWeek;
    counts: readonly [number, number];
    achievedWeek: string;
  }>([
    {
      goalType: "RECORDED_WEEKS",
      name: "하나도 끝내지 못한 주도 기록이 있으면 센다",
      completedTodosByWeek: { "2026-W1": 10, "2026-W3": 0, "2026-W7": 4 },
      counts: [3, 4],
      achievedWeek: "2026-W7",
    },
    {
      goalType: "PERFECT_WEEKS",
      name: "할 일을 모두 끝낸 주만 센다",
      completedTodosByWeek: { "2026-W1": 10, "2026-W2": 9, "2026-W3": 10 },
      counts: [2, 3],
      achievedWeek: "2026-W3",
    },
    {
      goalType: "STREAK_WEEKS",
      name: "53주인 해의 끝에서 다음 해 1주로 이어 센다",
      completedTodosByWeek: { "2026-W52": 1, "2026-W53": 1, "2027-W1": 1 },
      counts: [3, 4],
      achievedWeek: "2027-W1",
    },
    {
      goalType: "COMPLETED_TODOS",
      name: "주마다 끝낸 할 일을 더한다",
      completedTodosByWeek: { "2026-W1": 6, "2026-W2": 0, "2026-W3": 5 },
      counts: [11, 12],
      achievedWeek: "2026-W3",
    },
  ])(
    "$goalType: [$name]. 목표에 닿은 주에 만나고 하나 모자라면 아직이다",
    ({ goalType, completedTodosByWeek, counts: [reached, notReached], achievedWeek }) => {
      // Given
      const achievements = createAchievements(completedTodosByWeek);

      // When
      const met = computeProgress({ goalType, targetCount: reached }, achievements);
      const unmet = computeProgress({ goalType, targetCount: notReached }, achievements);

      // Then
      expect(met).toEqual({ currentCount: reached, achievedWeek });
      expect(unmet).toEqual({ currentCount: reached, achievedWeek: null });
    },
  );

  it("연속이 끊기면 지금 연속만 줄고 만난 주는 그대로 남는다", () => {
    // Given
    const achievements = createAchievements({
      "2026-W1": 1,
      "2026-W2": 1,
      "2026-W3": 1,
      "2026-W5": 1,
    });

    // When
    const progress = computeProgress({ goalType: "STREAK_WEEKS", targetCount: 3 }, achievements);

    // Then
    expect(progress).toEqual({ currentCount: 1, achievedWeek: "2026-W3" });
  });

  it("지금 연속은 주간 성취 요약의 연속 주와 같은 수다", () => {
    // Given
    const achievements = createAchievements({
      "2026-W51": 1,
      "2026-W53": 0,
      "2027-W1": 1,
      "2027-W2": 1,
    });

    // When
    const progress = computeProgress({ goalType: "STREAK_WEEKS", targetCount: 4 }, achievements);
    const summary = summarizeWeeklyAchievements({ year: 2027, achievements });

    // Then
    expect(progress?.currentCount).toBe(summary.currentStreak);
    expect(summary.currentStreak).toBe(3);
  });
});

describe("hasNewCatBadge — 그 주의 기록으로 처음 만난 고양이가 있는지", () => {
  const isoWeek = IsoWeek.reconstitute(2026, 10);

  it.each<{ name: string; completedTodosByWeek: CompletedTodosByWeek; expected: boolean }>([
    { name: "기록이 없으면 없다", completedTodosByWeek: {}, expected: false },
    {
      name: "그 주가 첫 기록이면 첫 고양이를 만난다",
      completedTodosByWeek: { "2026-W10": 1 },
      expected: true,
    },
    {
      name: "두 번째 기록은 어느 목표에도 닿지 않는다",
      completedTodosByWeek: { "2026-W9": 1, "2026-W10": 1 },
      expected: false,
    },
    {
      name: "네 번째 기록이면 만난다",
      completedTodosByWeek: { "2026-W3": 1, "2026-W5": 1, "2026-W7": 1, "2026-W10": 1 },
      expected: true,
    },
    {
      name: "다섯 번째 기록은 이미 만난 고양이라 새롭지 않다",
      completedTodosByWeek: {
        "2026-W1": 1,
        "2026-W3": 1,
        "2026-W5": 1,
        "2026-W7": 1,
        "2026-W10": 1,
      },
      expected: false,
    },
    {
      name: "처음으로 모두 끝낸 주면 만난다",
      completedTodosByWeek: { "2026-W9": 9, "2026-W10": 10 },
      expected: true,
    },
    {
      name: "두 번째로 모두 끝낸 주는 새롭지 않다",
      completedTodosByWeek: { "2026-W9": 10, "2026-W10": 10 },
      expected: false,
    },
    {
      name: "다음 주에 만난 고양이는 세지 않는다",
      completedTodosByWeek: { "2026-W9": 1, "2026-W10": 9, "2026-W11": 10 },
      expected: false,
    },
    {
      name: "그 주의 기록이 없으면 없다",
      completedTodosByWeek: { "2026-W9": 1 },
      expected: false,
    },
    {
      name: "지난해 같은 번호의 주에 만난 고양이는 세지 않는다",
      completedTodosByWeek: { "2025-W10": 1, "2026-W10": 1 },
      expected: false,
    },
  ])("$name → $expected", ({ completedTodosByWeek, expected }) => {
    // Given
    const achievements = createAchievements(completedTodosByWeek);

    // When
    const result = hasNewCatBadge({ goals: CAT_BADGE_GOALS, achievements, isoWeek });

    // Then
    expect(result).toBe(expected);
  });
});
