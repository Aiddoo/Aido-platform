import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MailModule } from "@nestjs/mail";

import { InquiryEmailSenderPort } from "./application/ports/inquiry-email-sender.port.js";
import {
  CodeEmailSenderPort,
  UserReportEmailSenderPort,
} from "./application/ports/queued-email-sender.port.js";
import { createMailModuleOptions } from "./infrastructure/adapters/nest-mail-module.config.js";
import { EmailDeliveryQueueProcessor } from "./infrastructure/jobs/email-delivery-queue.processor.js";
import { notificationEmailMessagesConfig } from "./notification-email-messages.config.js";
import { NOTIFICATION_EMAIL_MESSAGES_PROVIDERS } from "./notification-email-messages.providers.js";

@Module({
  imports: [
    ConfigModule.forFeature(notificationEmailMessagesConfig),
    // Mailer는 이 slice만 쓰므로 전역으로 열지 않는다
    MailModule.forRootAsync({
      isGlobal: false,
      imports: [ConfigModule.forFeature(notificationEmailMessagesConfig)],
      inject: [notificationEmailMessagesConfig.KEY],
      useFactory: createMailModuleOptions,
    }),
  ],
  providers: [...NOTIFICATION_EMAIL_MESSAGES_PROVIDERS, EmailDeliveryQueueProcessor],
  exports: [CodeEmailSenderPort, InquiryEmailSenderPort, UserReportEmailSenderPort],
})
export class NotificationEmailMessagesModule {}
