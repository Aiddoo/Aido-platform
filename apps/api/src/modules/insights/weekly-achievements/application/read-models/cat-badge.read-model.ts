import type { CatBadgeProgress } from "../../domain/cat-badge-progress.domain-service.js";

export interface CatBadgeReadModel extends Omit<CatBadgeProgress, "achievedWeek"> {
  /** 목표를 처음 채운 주가 사용자 저장 시간대에서 끝난 순간. 아직이면 null이다 */
  readonly achievedAt: Temporal.Instant | null;
}
