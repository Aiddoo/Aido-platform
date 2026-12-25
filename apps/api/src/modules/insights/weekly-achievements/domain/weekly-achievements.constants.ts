import type { CatBadgeGoal } from "./cat-badge-progress.domain-service.js";

/** 고양이마다 만나는 기준. 응답과 화면의 차례이고, 이미 만난 고양이가 사라지지 않게 목표는 낮추기만 한다 */
export const CAT_BADGE_GOALS = [
  { id: "default", goalType: "RECORDED_WEEKS", targetCount: 1 },
  { id: "orange_tabby", goalType: "PERFECT_WEEKS", targetCount: 1 },
  { id: "scottish_fold", goalType: "RECORDED_WEEKS", targetCount: 4 },
  { id: "black_cat", goalType: "STREAK_WEEKS", targetCount: 4 },
  { id: "white_cat", goalType: "COMPLETED_TODOS", targetCount: 100 },
  { id: "siamese", goalType: "PERFECT_WEEKS", targetCount: 30 },
  { id: "cream_cat", goalType: "STREAK_WEEKS", targetCount: 52 },
  { id: "tuxedo_cat", goalType: "RECORDED_WEEKS", targetCount: 100 },
  { id: "russian_blue", goalType: "COMPLETED_TODOS", targetCount: 2000 },
] as const satisfies readonly CatBadgeGoal[];
