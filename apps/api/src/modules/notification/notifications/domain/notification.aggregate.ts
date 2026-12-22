import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { AggregateRoot } from "#api/shared/domain/model/aggregate-root";

import type { NotificationType } from "../../shared/domain/notification-type.constants.js";
import { NotificationId } from "./notification-id.vo.js";
import { notificationAccessDenied } from "./notifications.errors.js";

export interface NotificationPrimitives {
  readonly id: number;
  readonly userId: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body: string;
  readonly copyKey: string | null;
  readonly copyFacts: Readonly<Record<string, unknown>> | null;
  readonly isRead: boolean;
  readonly readAt: Temporal.Instant | null;
  readonly openedAt: Temporal.Instant | null;
  readonly createdAt: Temporal.Instant;
}

interface NotificationProps {
  readonly userId: UserId;
  readonly type: NotificationType;
  readonly title: string;
  readonly body: string;
  readonly copyKey: string | null;
  readonly copyFacts: Readonly<Record<string, unknown>> | null;
  isRead: boolean;
  readAt: Temporal.Instant | null;
  openedAt: Temporal.Instant | null;
  readonly createdAt: Temporal.Instant;
}

// 작업 원장 행이다. 발행은 중복 방지 인덱스로 거르는 집합 insert라 저장소가 만들고, 읽음처럼 한 행을 바꿀 때만 복원한다
export class Notification extends AggregateRoot<NotificationId, NotificationProps> {
  static reconstitute(primitives: NotificationPrimitives): Notification {
    return new Notification(NotificationId.reconstitute(primitives.id), {
      userId: UserId.reconstitute(primitives.userId),
      type: primitives.type,
      title: primitives.title,
      body: primitives.body,
      copyKey: primitives.copyKey,
      copyFacts: primitives.copyFacts,
      isRead: primitives.isRead,
      readAt: primitives.readAt,
      openedAt: primitives.openedAt,
      createdAt: primitives.createdAt,
    });
  }

  get userId(): UserId {
    return this.props.userId;
  }

  get readAt(): Temporal.Instant | null {
    return this.props.readAt;
  }

  // 이미 읽은 알림이어도 남의 알림이면 소유권 오류가 먼저다
  markRead(requesterId: UserId, now: Temporal.Instant): boolean {
    if (!this.props.userId.equals(requesterId)) {
      throw notificationAccessDenied(this.id.value);
    }
    if (this.props.isRead) {
      return false;
    }
    this.props.isRead = true;
    this.props.readAt = now;
    return true;
  }

  // 열면 읽음도 맞추되, 알림함에서 먼저 읽었으면 그때의 시각을 남긴다
  open(now: Temporal.Instant): boolean {
    if (this.props.openedAt != null) {
      return false;
    }
    this.props.openedAt = now;
    this.props.isRead = true;
    this.props.readAt ??= now;
    return true;
  }

  toPrimitives(): NotificationPrimitives {
    return {
      id: this.id.value,
      userId: this.props.userId.value,
      type: this.props.type,
      title: this.props.title,
      body: this.props.body,
      copyKey: this.props.copyKey,
      copyFacts: this.props.copyFacts,
      isRead: this.props.isRead,
      readAt: this.props.readAt,
      openedAt: this.props.openedAt,
      createdAt: this.props.createdAt,
    };
  }
}
