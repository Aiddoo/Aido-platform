import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationRecipientLocaleReaderPort } from "../../../push-dispatches/notification-push-dispatches.public.js";
import { createCheerReceivedNotificationMessage } from "../../../shared/application/messages/social-notification.messages.js";
import { TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY } from "../../../shared/domain/transactional-notification-campaign.constants.js";
import { NotificationLogEvent } from "../notifications.log-events.js";
import type { PublishDeduplicatedNotificationUseCase } from "./publish-deduplicated-notification.use-case.js";

export interface SendCheerNotificationInput {
  readonly cheerId: number;
  readonly senderId: string;
  readonly receiverId: string;
  readonly senderName: string;
  readonly message?: string;
}

interface SendCheerNotificationDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly notificationPublisher: Pick<PublishDeduplicatedNotificationUseCase, "execute">;
  readonly recipientLocaleReader: Pick<NotificationRecipientLocaleReaderPort, "getLocale">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendCheerNotificationUseCase {
  readonly #dependencies: SendCheerNotificationDependencies;

  constructor(dependencies: SendCheerNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: SendCheerNotificationInput): Promise<void> {
    const locale = await this.#dependencies.recipientLocaleReader.getLocale(
      UserId.reconstitute(input.receiverId),
    );
    const variantContext = {
      campaignKey: TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.CHEER_RECEIVED,
      recipientId: input.receiverId,
      occurrenceKey: String(input.cheerId),
    };
    const message = createCheerReceivedNotificationMessage({
      translator: this.#dependencies.translator,
      senderName: input.senderName,
      message: input.message,
      locale,
      variantContext,
    });

    const notification = await this.#dependencies.notificationPublisher.execute({
      userId: input.receiverId,
      type: "CHEER_RECEIVED",
      title: message.title,
      body: message.body,
      copyKey: message.copyKey,
      copyFacts: message.copyFacts,
      cheerId: input.cheerId,
      friendId: input.senderId,
      // 보낸 사람은 받은 사람이 응원을 신고·차단할 때 확인 문구에 이름을 보여 주는 데 쓴다
      metadata: {
        senderId: input.senderId,
        senderName: input.senderName,
        ...(input.message ? { message: input.message } : {}),
      },
      campaignKey: variantContext.campaignKey,
      variantId: message.variantId,
    });
    if (notification == null) {
      return;
    }
    this.#dependencies.logger.log({
      event: NotificationLogEvent.SEND_CHEER_NOTIFICATION_SENT,
      userId: input.receiverId,
    });
  }
}
