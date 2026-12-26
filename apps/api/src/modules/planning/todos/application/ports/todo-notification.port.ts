import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoCompletionMilestone } from "../../domain/todo-completion.domain-service.js";

export interface FriendCompletedPayload {
  friendId: UserId;
  friendName: string;
  notifyUserIds: readonly UserId[];
  timezone: string;
}

export interface MilestoneReachedPayload {
  userId: UserId;
  milestone: TodoCompletionMilestone;
}

// 페이로드 계약은 이 포트가 소유하고 notification 작업 데이터로의 변환은 어댑터가 한다
export abstract class TodoNotificationPort {
  abstract enqueueFriendCompleted(payload: FriendCompletedPayload): Promise<void>;
  abstract enqueueMilestoneReached(payload: MilestoneReachedPayload): Promise<void>;
}
