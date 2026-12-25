import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationMilestone } from "../../../shared/domain/notification-milestone.constants.js";
import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";

export interface ExistsRecentNotificationQuery {
  readonly userId: UserId;
  readonly type: NotificationType;
  readonly since: Temporal.Instant;
  readonly friendId?: UserId;
  readonly todoId?: TodoId;
}

export interface ListAlreadyNotifiedUserIdsQuery {
  readonly userIds: readonly UserId[];
  readonly type: NotificationType;
  readonly notificationDate: Temporal.PlainDate;
  readonly friendId?: UserId;
}

export interface ListWinbackStagesSinceQuery {
  // 사용자마다 이 순간(마지막 활동) 뒤에 만든 알림만 센다
  readonly recipients: readonly { readonly userId: UserId; readonly since: Temporal.Instant }[];
}

export interface ListNudgeSuggestedFriendsQuery {
  readonly userIds: readonly UserId[];
  // 알림 날짜 [start, end)
  readonly start: Temporal.PlainDate;
  readonly end: Temporal.PlainDate;
}

export interface ListUserIdsNotifiedWithCopyQuery {
  readonly userIds: readonly UserId[];
  readonly types: readonly NotificationType[];
  /** `<그룹>.<템플릿>` 앞부분. 하나라도 맞으면 받은 것이다 */
  readonly copyKeyPrefixes: readonly string[];
  /** 이 알림 날짜부터(포함) */
  readonly since: Temporal.PlainDate;
}

// 중복 발송 판단에 쓰는 알림 이력 조회다
export abstract class NotificationHistoryReaderPort {
  abstract existsRecentNotification(query: ExistsRecentNotificationQuery): Promise<boolean>;
  abstract listAlreadyNotifiedUserIds(query: ListAlreadyNotifiedUserIdsQuery): Promise<Set<string>>;
  // 같은 종류 안에서 어떤 문구를 받았는지로 판단한다. 문구 키가 없는 옛 행은 세지 않는다
  abstract listUserIdsNotifiedWithCopy(
    query: ListUserIdsNotifiedWithCopyQuery,
  ): Promise<ReadonlySet<string>>;
  // 사용자 id → 받은 WINBACK 단계(metadata.stage)
  abstract listWinbackStagesSince(
    query: ListWinbackStagesSinceQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>>;
  // 사용자 id → 찔러보라고 제안받은 친구 id
  abstract listNudgeSuggestedFriends(
    query: ListNudgeSuggestedFriendsQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>>;
  abstract hasMilestoneNotification(
    userId: UserId,
    milestone: NotificationMilestone,
  ): Promise<boolean>;
}
