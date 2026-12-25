import { Injectable } from "@nestjs/common";

import {
  NotificationEventQueuePort,
  SentCheerId,
} from "#api/modules/notification/notifications/notification-notifications-queries.public";

import {
  CheerNotifierPort,
  type CheerSentNotification,
} from "../../application/ports/cheer-notifier.port.js";

@Injectable()
export class CheerNotifierAdapter extends CheerNotifierPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;

  constructor(notificationEventQueue: NotificationEventQueuePort) {
    super();
    this.#notificationEventQueue = notificationEventQueue;
  }

  notifyCheerSent(notification: CheerSentNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueCheerSent({
      cheerId: SentCheerId.reconstitute(notification.cheerId.value),
      senderId: notification.senderId,
      receiverId: notification.receiverId,
      senderName: notification.senderName,
      message: notification.message,
    });
  }
}
