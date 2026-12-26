import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 한 사람이 UTC 하루 동안 남기는 확인 기록 */
export interface TodoSeriesCatchUpCheck {
  readonly userId: UserId;
  readonly date: Temporal.PlainDate;
}

/**
 * 반복 할 일의 뒤처짐을 다시 확인해도 되는 시각. 잃어도 되는 기록이라 구현은 던지지 않는다.
 * 저장소가 죽으면 기록이 없는 것과 같아 요청마다 확인한다. 오늘 회차가 빠지는 것보다 조회 한 번이 낫다.
 */
export abstract class TodoSeriesCatchUpThrottlePort {
  abstract findNextCheckAt(check: TodoSeriesCatchUpCheck): Promise<Temporal.Instant | null>;
  abstract storeNextCheckAt(
    check: TodoSeriesCatchUpCheck,
    nextCheckAt: Temporal.Instant,
  ): Promise<void>;
}
