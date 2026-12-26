import { completionRate, isAllCompleted } from "./completion-rate.js";

/** 주간 배지 종류. 앱 배지 그림과 주간 리마인더 푸시 문구가 같은 판정을 쓴다 */
export const WEEKLY_ACHIEVEMENT_BADGES = ["perfect", "almost", "completed"] as const;
export type WeeklyAchievementBadge = (typeof WEEKLY_ACHIEVEMENT_BADGES)[number];

const ALMOST_RATE_PERCENT = 90;

/**
 * 한 주 할 일 수로 정하는 배지. 모두 끝낸 주만 perfect, 완료율(completionRate)이 90% 이상이면 almost, 나머지는 completed다.
 * 할 일이 없는 주는 completed다
 */
export function weeklyAchievementBadge(
  completedCount: number,
  totalCount: number,
): WeeklyAchievementBadge {
  if (isAllCompleted(completedCount, totalCount)) {
    return "perfect";
  }
  return completionRate(completedCount, totalCount) >= ALMOST_RATE_PERCENT ? "almost" : "completed";
}

interface WeeklyBadgeRemaining {
  /** almost까지 남은 수. 할 일이 적어 모두 끝내야만 90%가 되는 주는 null */
  readonly almost: number | null;
  /** perfect까지 남은 수. 할 일이 없는 주는 null */
  readonly perfect: number | null;
}

/**
 * 주간 배지까지 더 끝내야 하는 할 일 수. 이미 닿은 배지는 0이다.
 * 배지는 반올림한 완료율로 정하므로 전체의 90%를 올림하지 않고 같은 판정을 하나씩 올려 가며 센다(77/86은 89.5%지만 almost다)
 */
export function calculateWeeklyBadgeRemaining({
  completedTodos,
  totalTodos,
}: {
  readonly completedTodos: number;
  readonly totalTodos: number;
}): WeeklyBadgeRemaining {
  if (totalTodos <= 0) {
    return { almost: null, perfect: null };
  }
  const perfect = totalTodos - completedTodos;
  if (weeklyAchievementBadge(totalTodos - 1, totalTodos) !== "almost") {
    return { almost: null, perfect };
  }
  let requiredCount = completedTodos;
  while (weeklyAchievementBadge(requiredCount, totalTodos) === "completed") {
    requiredCount += 1;
  }
  return { almost: requiredCount - completedTodos, perfect };
}
