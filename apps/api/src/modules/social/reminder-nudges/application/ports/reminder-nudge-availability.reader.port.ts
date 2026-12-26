import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { ReminderNudgeAvailabilityReadModel } from "../read-models/reminder-nudge-availability.read-model.js";

interface ReminderNudgeReceiver {
  readonly userId: UserId;
  readonly isFriend: boolean;
}

export interface ListReminderNudgeAvailabilityParams {
  readonly senderId: UserId;
  readonly receivers: readonly ReminderNudgeReceiver[];
  // 보낸 사람이 요청한 시간대의 오늘이다. 리마인드 콕 보내기도 같은 오늘로 본다
  readonly today: Temporal.PlainDate;
  readonly now: Temporal.Instant;
}

// 친구·초대한 친구 목록에 리마인드 콕 상태를 붙이는 조회다
export abstract class ReminderNudgeAvailabilityReaderPort {
  // 받은 사람들과 같은 순서·같은 길이다. 사람 수와 상관없이 두 문장으로 읽는다
  abstract listForReceivers(
    params: ListReminderNudgeAvailabilityParams,
  ): Promise<ReminderNudgeAvailabilityReadModel[]>;
}
