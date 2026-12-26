import { Module } from "@nestjs/common";

import { NotificationQueueAdapter } from "./notification-queue.adapter.js";
import { PushReceiptScheduler } from "./push-receipt.scheduler.js";

/** 다른 Context가 알림 작업을 넣을 때 쓴다. NotificationNotificationsModule과 나눠 순환 참조를 막는다 */
@Module({
  providers: [NotificationQueueAdapter, PushReceiptScheduler],
  exports: [NotificationQueueAdapter],
})
export class NotificationQueueModule {}
