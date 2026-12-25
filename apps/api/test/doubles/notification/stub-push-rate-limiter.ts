import {
  type EngagementPushRateLimitRequest,
  type GeneralPushRateLimitRequest,
  type PushRateLimitRequest,
  type PushRateLimitReservation,
  PushRateLimiterPort,
} from "#api/modules/notification/push-dispatches/application/ports/push-rate-limiter.port";

function toReservation(
  limitedUserIds: ReadonlySet<string>,
  { userId }: GeneralPushRateLimitRequest,
): PushRateLimitReservation {
  return limitedUserIds.has(userId.value) ? "limited" : "reserved";
}

// 정한 사용자만 제한에 걸린 것으로 답하고 받은 예약 요청을 남긴다
export class StubPushRateLimiter extends PushRateLimiterPort {
  readonly limitedGeneralUserIds = new Set<string>();
  readonly limitedEngagementUserIds = new Set<string>();
  readonly limitedBatchUserIds = new Set<string>();
  readonly generalRequests: GeneralPushRateLimitRequest[] = [];
  readonly engagementRequests: EngagementPushRateLimitRequest[] = [];
  readonly batchRequests: PushRateLimitRequest[][] = [];

  get reservationCount(): number {
    return this.generalRequests.length + this.engagementRequests.length + this.batchRequests.length;
  }

  async reserveGeneral(request: GeneralPushRateLimitRequest): Promise<PushRateLimitReservation> {
    this.generalRequests.push(request);
    return toReservation(this.limitedGeneralUserIds, request);
  }

  async reserveEngagement(
    request: EngagementPushRateLimitRequest,
  ): Promise<PushRateLimitReservation> {
    this.engagementRequests.push(request);
    return toReservation(this.limitedEngagementUserIds, request);
  }

  async reserveBatch(
    requests: readonly PushRateLimitRequest[],
  ): Promise<readonly PushRateLimitReservation[]> {
    this.batchRequests.push([...requests]);
    return requests.map((request) => toReservation(this.limitedBatchUserIds, request));
  }
}
