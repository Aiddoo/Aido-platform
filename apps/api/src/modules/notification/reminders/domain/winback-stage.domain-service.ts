import { WINBACK_DAYS } from "./recipient-activity.constants.js";

export type WinbackStageName = "day14" | "day30";

/** 권유할 단계. 첫 단계의 날을 서버가 놓쳤으면 마지막 단계 전까지 첫 단계로 본다. 보낼 날이 아니면 null이다 */
export function resolveWinbackStage(daysSinceLastUse: number): WinbackStageName | null {
  if (daysSinceLastUse < WINBACK_DAYS.FIRST || daysSinceLastUse > WINBACK_DAYS.LAST) {
    return null;
  }
  return daysSinceLastUse === WINBACK_DAYS.LAST ? "day30" : "day14";
}
