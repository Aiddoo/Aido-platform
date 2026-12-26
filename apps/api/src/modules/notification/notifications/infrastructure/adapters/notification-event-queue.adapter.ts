import { Injectable } from "@nestjs/common";

import {
  type BillingIssueNotificationEvent,
  type CheerSentNotificationEvent,
  type FollowMutualNotificationEvent,
  type FollowNewNotificationEvent,
  type FriendCompletedNotificationEvent,
  type MilestoneReachedNotificationEvent,
  NotificationEventQueuePort,
  type NudgeSentNotificationEvent,
} from "../../application/ports/notification-event-queue.port.js";
import { NotificationQueueAdapter } from "../jobs/notification-queue.adapter.js";

// 배포 중에는 옛 서버와 새 서버가 같은 큐를 읽어, 저장하는 작업 내용은 id VO가 아닌 원시값으로 둔다
@Injectable()
export class NotificationEventQueueAdapter extends NotificationEventQueuePort {
  readonly #queue: NotificationQueueAdapter;

  constructor(queue: NotificationQueueAdapter) {
    super();
    this.#queue = queue;
  }

  enqueueFollowNew(event: FollowNewNotificationEvent): Promise<void> {
    return this.#queue.enqueueFollowNew({
      followerId: event.followerId.value,
      followingId: event.followingId.value,
      followerName: event.followerName,
    });
  }

  enqueueFollowMutual(event: FollowMutualNotificationEvent): Promise<void> {
    return this.#queue.enqueueFollowMutual({
      userId: event.userId.value,
      friendId: event.friendId.value,
      friendName: event.friendName,
    });
  }

  enqueueNudgeSent(event: NudgeSentNotificationEvent): Promise<void> {
    return this.#queue.enqueueNudgeSent({
      nudgeId: event.nudgeId.value,
      senderId: event.senderId.value,
      receiverId: event.receiverId.value,
      senderName: event.senderName,
      todoId: event.todoId?.value,
      todoTitle: event.todoTitle,
      message: event.message,
    });
  }

  enqueueCheerSent(event: CheerSentNotificationEvent): Promise<void> {
    return this.#queue.enqueueCheerSent({
      cheerId: event.cheerId.value,
      senderId: event.senderId.value,
      receiverId: event.receiverId.value,
      senderName: event.senderName,
      message: event.message,
    });
  }

  enqueueBillingIssue(event: BillingIssueNotificationEvent): Promise<void> {
    return this.#queue.enqueueBillingIssue({ userId: event.userId.value }, event.occurredAt);
  }

  enqueueFriendCompleted(event: FriendCompletedNotificationEvent): Promise<void> {
    return this.#queue.enqueueFriendCompleted({
      friendId: event.friendId.value,
      friendName: event.friendName,
      notifyUserIds: event.notifyUserIds.map((userId) => userId.value),
      timezone: event.timezone,
    });
  }

  enqueueMilestoneReached(event: MilestoneReachedNotificationEvent): Promise<void> {
    return this.#queue.enqueueMilestoneReached({
      userId: event.userId.value,
      milestone: event.milestone,
    });
  }
}
