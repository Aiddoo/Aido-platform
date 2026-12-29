import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 사용자가 아침·저녁 리마인더 시간을 바꿨을 때. 바꾼 시각이 지금이면 바로 보낸다 */
export interface ReminderHourChangedRequest {
  readonly userId: UserId;
  readonly timezone: string;
  /** 바꾸지 않은 값은 비어 있다 */
  readonly morningReminderHour?: number;
  readonly morningReminderMinute?: number;
  readonly eveningReminderHour?: number;
  readonly eveningReminderMinute?: number;
}

export interface SocialDigestEnqueueRequest {
  readonly notificationDate: Temporal.PlainDate;
  readonly timezone: string;
  readonly recipientUserIds: readonly UserId[];
}

export interface TimezoneReminderRetry {
  readonly minute: Temporal.Instant;
  readonly timezones: readonly string[];
}

export abstract class TimezoneReminderEnqueuerPort {
  abstract enqueueReminderHourChanged(request: ReminderHourChangedRequest): void;
  abstract enqueueSocialDigest(request: SocialDigestEnqueueRequest): Promise<void>;
  // 재시도는 완료 커서와 같은 트랜잭션에 남겨야 하므로 등록을 기다린다.
  abstract enqueueRetries(groups: readonly TimezoneReminderRetry[]): Promise<void>;
}
