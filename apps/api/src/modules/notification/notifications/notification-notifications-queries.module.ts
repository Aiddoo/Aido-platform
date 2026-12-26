import { Module } from "@nestjs/common";

import { NotificationEventQueuePort } from "./application/ports/notification-event-queue.port.js";
import { UnreadNotificationCountReaderPort } from "./application/ports/unread-notification-count.reader.port.js";
import { NotificationEventQueueAdapter } from "./infrastructure/adapters/notification-event-queue.adapter.js";
import { NotificationQueueAdapter } from "./infrastructure/jobs/notification-queue.adapter.js";
import { DrizzleNotificationReader } from "./infrastructure/persistence/drizzle-notification.reader.js";

// 푸시 발송이 배지에 실을 안 읽은 수와 다른 Context가 알림 이벤트를 넣는 포트만 연다. 기능 Module은 identity 설정과
// 푸시 발송 Module을 import하므로 이 Module은 다른 Module을 import하지 않아 순환하지 않는다
@Module({
  providers: [
    { provide: UnreadNotificationCountReaderPort, useClass: DrizzleNotificationReader },
    NotificationQueueAdapter,
    { provide: NotificationEventQueuePort, useClass: NotificationEventQueueAdapter },
  ],
  exports: [UnreadNotificationCountReaderPort, NotificationEventQueuePort],
})
export class NotificationNotificationsQueriesModule {}
