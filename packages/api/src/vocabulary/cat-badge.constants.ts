/** 고양이를 만나는 기준. 넷 다 이미 끝난 주의 주간 기록으로만 센다 */
export const CAT_BADGE_GOAL_TYPES = [
  "RECORDED_WEEKS",
  "PERFECT_WEEKS",
  "STREAK_WEEKS",
  "COMPLETED_TODOS",
] as const;
export type CatBadgeGoalType = (typeof CAT_BADGE_GOAL_TYPES)[number];

/** 앱이 모르는 새 고양이나 새 기준을 읽은 값. 서버는 이 값을 보내지 않는다 */
export const CAT_BADGE_UNKNOWN = "UNKNOWN";
