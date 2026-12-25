import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PushDispatchId } from "../../domain/push-dispatch-id.vo.js";

export interface GeneralPushRateLimitRequest {
  readonly dispatchId: PushDispatchId;
  readonly userId: UserId;
}

export interface EngagementPushRateLimitRequest extends GeneralPushRateLimitRequest {
  // 사용자 현지 날짜(YYYY-MM-DD)
  readonly localDate: string;
}

export interface PushRateLimitRequest extends GeneralPushRateLimitRequest {
  // 자동 참여 유도 푸시일 때만 사용자 현지 날짜(YYYY-MM-DD)를 준다
  readonly engagementLocalDate?: string;
}

const PUSH_RATE_LIMIT_RESERVATIONS = ["reserved", "limited"] as const;
export type PushRateLimitReservation = (typeof PUSH_RATE_LIMIT_RESERVATIONS)[number];

/** 사용자별 푸시 발송 빈도 제한. 제한을 넘지 않았을 때만 횟수를 올린다 */
export abstract class PushRateLimiterPort {
  abstract reserveGeneral(request: GeneralPushRateLimitRequest): Promise<PushRateLimitReservation>;
  /** 하루 2회, 최소 4시간 간격. 날짜는 사용자 현지 기준이다 */
  abstract reserveEngagement(
    request: EngagementPushRateLimitRequest,
  ): Promise<PushRateLimitReservation>;
  /** 결과는 입력 순서를 지킨다 */
  abstract reserveBatch(
    requests: readonly PushRateLimitRequest[],
  ): Promise<readonly PushRateLimitReservation[]>;
}
