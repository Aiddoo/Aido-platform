import { Module } from "@nestjs/common";

import { IdentityUserPreferencesModule } from "#api/modules/identity/user-preferences/identity-user-preferences.module";

import { NotificationPushDevicesModule } from "../push-devices/notification-push-devices.module.js";
import { NotificationPushDispatchesModule } from "../push-dispatches/notification-push-dispatches.module.js";
import {
  ActorNotificationRemoverPort,
  RecipientUnreadCountInvalidatorPort,
} from "./application/ports/actor-notification-cleanup.port.js";
import { NotificationBatchPublisherPort } from "./application/ports/notification-batch-publisher.port.js";
import { NotificationHistoryReaderPort } from "./application/ports/notification-history.reader.port.js";
import { NotificationInboxReaderPort } from "./application/ports/notification-inbox.reader.port.js";
import { NotificationPublisherPort } from "./application/ports/notification-publisher.port.js";
import { NotificationRepositoryPort } from "./application/ports/notification.repository.port.js";
import { PublishNotificationBatchUseCase } from "./application/use-cases/publish-notification-batch.use-case.js";
import { PublishNotificationUseCase } from "./application/use-cases/publish-notification.use-case.js";
import { MarketingConsentReconfirmProcessor } from "./infrastructure/jobs/marketing-consent-reconfirm.processor.js";
import { MarketingConsentReconfirmScheduler } from "./infrastructure/jobs/marketing-consent-reconfirm.scheduler.js";
import { NotificationHistoryPurgeProcessor } from "./infrastructure/jobs/notification-history-purge.processor.js";
import { NotificationHistoryPurgeScheduler } from "./infrastructure/jobs/notification-history-purge.scheduler.js";
import { NotificationQueueProcessor } from "./infrastructure/jobs/notification-queue.processor.js";
import { PushReceiptScheduler } from "./infrastructure/jobs/push-receipt.scheduler.js";
import { NOTIFICATION_NOTIFICATIONS_PROVIDERS } from "./notification-notifications.providers.js";
import { NotificationInboxController } from "./presentation/http/v1/notification-inbox.controller.js";
import { NotificationController } from "./presentation/http/v1/notification.controller.js";

@Module({
  imports: [
    IdentityUserPreferencesModule,
    NotificationPushDevicesModule,
    NotificationPushDispatchesModule,
  ],
  controllers: [NotificationController, NotificationInboxController],
  providers: [
    ...NOTIFICATION_NOTIFICATIONS_PROVIDERS,
    NotificationQueueProcessor,
    PushReceiptScheduler,
    MarketingConsentReconfirmScheduler,
    MarketingConsentReconfirmProcessor,
    NotificationHistoryPurgeScheduler,
    NotificationHistoryPurgeProcessor,
  ],
  exports: [
    PublishNotificationUseCase,
    PublishNotificationBatchUseCase,
    NotificationPublisherPort,
    NotificationBatchPublisherPort,
    NotificationHistoryReaderPort,
    NotificationInboxReaderPort,
    NotificationRepositoryPort,
    ActorNotificationRemoverPort,
    RecipientUnreadCountInvalidatorPort,
  ],
})
export class NotificationNotificationsModule {}
