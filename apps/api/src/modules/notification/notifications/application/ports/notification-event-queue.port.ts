import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationMilestone } from "../../../shared/domain/notification-milestone.constants.js";
import type { SentCheerId } from "../../domain/sent-cheer-id.vo.js";
import type { SentNudgeId } from "../../domain/sent-nudge-id.vo.js";

export interface FollowNewNotificationEvent {
  readonly followerId: UserId;
  readonly followingId: UserId;
  readonly followerName: string;
}

export interface FollowMutualNotificationEvent {
  readonly userId: UserId;
  readonly friendId: UserId;
  readonly friendName: string;
}

export interface NudgeSentNotificationEvent {
  readonly nudgeId: SentNudgeId;
  readonly senderId: UserId;
  readonly receiverId: UserId;
  readonly senderName: string;
  readonly todoId?: TodoId;
  readonly todoTitle?: string;
  readonly message?: string;
}

export interface CheerSentNotificationEvent {
  readonly cheerId: SentCheerId;
  readonly senderId: UserId;
  readonly receiverId: UserId;
  readonly senderName: string;
  readonly message?: string;
}

export interface BillingIssueNotificationEvent {
  readonly userId: UserId;
  readonly occurredAt: Temporal.Instant;
}

export interface FriendCompletedNotificationEvent {
  readonly friendId: UserId;
  readonly friendName: string;
  readonly notifyUserIds: readonly UserId[];
  readonly timezone: string;
}

export interface MilestoneReachedNotificationEvent {
  readonly userId: UserId;
  readonly milestone: NotificationMilestone;
}

// 부르는 쪽의 트랜잭션 안에서 넣어 상태 변경과 함께 커밋한다. 실패는 부르는 쪽에 던지고, 같은 이벤트는 한 번만 저장한다
export abstract class NotificationEventQueuePort {
  abstract enqueueFollowNew(event: FollowNewNotificationEvent): Promise<void>;
  abstract enqueueFollowMutual(event: FollowMutualNotificationEvent): Promise<void>;
  abstract enqueueNudgeSent(event: NudgeSentNotificationEvent): Promise<void>;
  abstract enqueueCheerSent(event: CheerSentNotificationEvent): Promise<void>;
  abstract enqueueBillingIssue(event: BillingIssueNotificationEvent): Promise<void>;
  abstract enqueueFriendCompleted(event: FriendCompletedNotificationEvent): Promise<void>;
  abstract enqueueMilestoneReached(event: MilestoneReachedNotificationEvent): Promise<void>;
}
