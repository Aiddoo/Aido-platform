import { Injectable } from "@nestjs/common";

import { NotificationEventQueuePort } from "#api/modules/notification/notifications/notification-notifications-queries.public";

import type {
  FirstFriendMilestoneNotification,
  FollowMutualNotification,
  FollowNewNotification,
  FriendshipNotifierPort,
} from "../../application/ports/friendship-notifier.port.js";

@Injectable()
export class FriendshipNotifierAdapter implements FriendshipNotifierPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;

  constructor(notificationEventQueue: NotificationEventQueuePort) {
    this.#notificationEventQueue = notificationEventQueue;
  }

  notifyFollowNew(payload: FollowNewNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueFollowNew(payload);
  }

  notifyFollowMutual(payload: FollowMutualNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueFollowMutual(payload);
  }

  notifyFirstFriendMilestone(payload: FirstFriendMilestoneNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueMilestoneReached({
      userId: payload.userId,
      milestone: "FIRST_FRIEND",
    });
  }
}
