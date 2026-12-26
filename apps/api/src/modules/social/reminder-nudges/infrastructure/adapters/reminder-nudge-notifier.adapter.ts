import { Injectable } from "@nestjs/common";

import {
  NotificationEventQueuePort,
  SentNudgeId,
} from "#api/modules/notification/notifications/notification-notifications-queries.public";

import type {
  ReminderNudgeNotifierPort,
  ReminderNudgeSentNotification,
} from "../../application/ports/reminder-nudge-notifier.port.js";

@Injectable()
export class ReminderNudgeNotifierAdapter implements ReminderNudgeNotifierPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;

  constructor(notificationEventQueue: NotificationEventQueuePort) {
    this.#notificationEventQueue = notificationEventQueue;
  }

  notifyNudgeSent(notification: ReminderNudgeSentNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueNudgeSent({
      nudgeId: SentNudgeId.reconstitute(notification.nudgeId.value),
      senderId: notification.senderId,
      receiverId: notification.receiverId,
      senderName: notification.senderName,
      message: notification.message,
    });
  }
}
