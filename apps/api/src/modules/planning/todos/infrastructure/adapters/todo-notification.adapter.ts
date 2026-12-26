import { Injectable } from "@nestjs/common";

import { NotificationEventQueuePort } from "#api/modules/notification/notifications/notification-notifications-queries.public";

import type {
  FriendCompletedPayload,
  MilestoneReachedPayload,
  TodoNotificationPort,
} from "../../application/ports/todo-notification.port.js";

@Injectable()
export class TodoNotificationAdapter implements TodoNotificationPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;

  constructor(notificationEventQueue: NotificationEventQueuePort) {
    this.#notificationEventQueue = notificationEventQueue;
  }

  enqueueFriendCompleted(payload: FriendCompletedPayload): Promise<void> {
    return this.#notificationEventQueue.enqueueFriendCompleted(payload);
  }

  enqueueMilestoneReached(payload: MilestoneReachedPayload): Promise<void> {
    return this.#notificationEventQueue.enqueueMilestoneReached(payload);
  }
}
