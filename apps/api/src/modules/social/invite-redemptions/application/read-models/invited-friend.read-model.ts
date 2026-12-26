import type { RedemptionRejectionReason, RedemptionStatus } from "@aido/api/vocabulary";

import type { ReminderNudgeAvailabilityReadModel } from "#api/modules/social/reminder-nudges/social-reminder-nudges-queries.public";
import type { CursorPage } from "#api/shared/application/cursor-page";

/** 초대한 친구 목록 한 줄 (사용자·프로필·활동일 수를 한 문장에 읽는다) */
export interface InvitedFriendReadModel {
  readonly userId: string;
  readonly name: string | null;
  readonly userTag: string;
  readonly profileImage: string | null;
  readonly status: RedemptionStatus;
  readonly activeDayCount: number;
  readonly joinedAt: Temporal.Instant;
  readonly qualifiedAt: Temporal.Instant | null;
  /** REJECTED가 아니면 null */
  readonly rejectionReason: RedemptionRejectionReason | null;
  /** 사용 시작을 기다리는 마감. JOINED가 아니면 null */
  readonly expiresAt: Temporal.Instant | null;
}

export interface InvitedFriendListItemReadModel extends InvitedFriendReadModel {
  readonly remindNudgeAvailability: ReminderNudgeAvailabilityReadModel;
}

/** 커서는 마지막으로 받은 초대받은 사람 userId다. totalCount는 거른 상태의 전체 수다. */
export interface InvitedFriendsPageReadModel extends CursorPage<
  InvitedFriendListItemReadModel,
  string
> {
  readonly totalCount: number;
}
