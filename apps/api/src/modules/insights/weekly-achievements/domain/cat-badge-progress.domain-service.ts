import type { CatBadgeGoalType, ProfileIconKey } from "@aido/api/vocabulary";
import { last, sortBy } from "es-toolkit";

import type { IsoWeek } from "./iso-week.vo.js";
import type { WeeklyAchievement } from "./weekly-achievement.aggregate.js";

export interface CatBadgeGoal {
  readonly id: ProfileIconKey;
  readonly goalType: CatBadgeGoalType;
  readonly targetCount: number;
}

export interface CatBadgeProgress extends CatBadgeGoal {
  /** 가장 최근 기록까지 센 수. 목표를 넘어도 그대로 센다 */
  readonly currentCount: number;
  /** 목표를 처음 채운 주. 한 번 채우면 연속이 끊겨도 남는다 */
  readonly achievedWeek: IsoWeek | null;
}

type GoalCounts = Readonly<Record<CatBadgeGoalType, number>>;

interface CountedWeek {
  readonly isoWeek: IsoWeek;
  /** 첫 기록부터 이 주까지 센 수 */
  readonly counts: GoalCounts;
}

const NO_COUNTS: GoalCounts = {
  RECORDED_WEEKS: 0,
  PERFECT_WEEKS: 0,
  STREAK_WEEKS: 0,
  COMPLETED_TODOS: 0,
};

/** 연속만 빈 주 다음에 1부터 다시 세고 나머지는 줄지 않는다. achievements는 연도·주 오름차순이다 */
function countThroughEachWeek(achievements: readonly WeeklyAchievement[]): CountedWeek[] {
  const countedWeeks: CountedWeek[] = [];
  for (const achievement of achievements) {
    const { isoWeek } = achievement;
    const previous = last(countedWeeks);
    const counts = previous?.counts ?? NO_COUNTS;
    const isStreakContinued = previous?.isoWeek.isFollowedBy(isoWeek) ?? false;
    countedWeeks.push({
      isoWeek,
      counts: {
        RECORDED_WEEKS: counts.RECORDED_WEEKS + 1,
        PERFECT_WEEKS: counts.PERFECT_WEEKS + (achievement.isPerfect() ? 1 : 0),
        STREAK_WEEKS: isStreakContinued ? counts.STREAK_WEEKS + 1 : 1,
        COMPLETED_TODOS: counts.COMPLETED_TODOS + achievement.completedTodos,
      },
    });
  }
  return countedWeeks;
}

/**
 * 끝난 주의 기록 전부로 센 고양이 배지. goals의 차례를 지킨다.
 * 연속 주는 주간 성취 요약의 currentStreak와 같은 규칙이라 마지막 기록 뒤에 비어 있는 주는 보지 않는다
 */
export function computeCatBadgeProgress(params: {
  readonly goals: readonly CatBadgeGoal[];
  readonly achievements: readonly WeeklyAchievement[];
}): CatBadgeProgress[] {
  const countedWeeks = countThroughEachWeek(
    sortBy(params.achievements, [
      (achievement) => achievement.isoWeek.year,
      (achievement) => achievement.isoWeek.week,
    ]),
  );
  const currentCounts = last(countedWeeks)?.counts ?? NO_COUNTS;
  return params.goals.map((goal) => ({
    ...goal,
    currentCount: currentCounts[goal.goalType],
    achievedWeek:
      countedWeeks.find(({ counts }) => goal.targetCount <= counts[goal.goalType])?.isoWeek ?? null,
  }));
}

/** 그 주의 기록으로 처음 만난 고양이가 있는지. 전부터 있던 고양이와 뒤에 만난 고양이는 세지 않는다 */
export function hasNewCatBadge(params: {
  readonly goals: readonly CatBadgeGoal[];
  readonly achievements: readonly WeeklyAchievement[];
  readonly isoWeek: IsoWeek;
}): boolean {
  const { goals, achievements, isoWeek } = params;
  return computeCatBadgeProgress({ goals, achievements }).some(
    ({ achievedWeek }) => achievedWeek?.equals(isoWeek) ?? false,
  );
}
