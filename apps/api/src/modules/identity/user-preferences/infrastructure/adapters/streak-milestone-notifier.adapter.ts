import { Injectable } from "@nestjs/common";

import { NotificationEventQueuePort } from "#api/modules/notification/notifications/notification-notifications-queries.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { StreakMilestoneNotifierPort } from "../../application/ports/streak-milestone-notifier.port.js";

@Injectable()
export class StreakMilestoneNotifierAdapter implements StreakMilestoneNotifierPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;

  constructor(notificationEventQueue: NotificationEventQueuePort) {
    this.#notificationEventQueue = notificationEventQueue;
  }

  notifyStreak3Reached(userId: UserId): Promise<void> {
    return this.#notificationEventQueue.enqueueMilestoneReached({ userId, milestone: "STREAK_3" });
  }
}
