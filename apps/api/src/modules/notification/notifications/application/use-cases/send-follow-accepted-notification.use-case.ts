import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationRecipientLocaleReaderPort } from "../../../push-dispatches/notification-push-dispatches.public.js";
import { createFollowAcceptedNotificationMessage } from "../../../shared/application/messages/social-notification.messages.js";
import { TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY } from "../../../shared/domain/transactional-notification-campaign.constants.js";
import { NotificationLogEvent } from "../notifications.log-events.js";
import type { PublishDeduplicatedNotificationUseCase } from "./publish-deduplicated-notification.use-case.js";

export interface SendFollowAcceptedNotificationInput {
  readonly userId: string;
  readonly friendId: string;
  readonly friendName: string;
}

interface SendFollowAcceptedNotificationDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly notificationPublisher: Pick<PublishDeduplicatedNotificationUseCase, "execute">;
  readonly recipientLocaleReader: Pick<NotificationRecipientLocaleReaderPort, "getLocale">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendFollowAcceptedNotificationUseCase {
  readonly #dependencies: SendFollowAcceptedNotificationDependencies;

  constructor(dependencies: SendFollowAcceptedNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: SendFollowAcceptedNotificationInput): Promise<void> {
    const locale = await this.#dependencies.recipientLocaleReader.getLocale(
      UserId.reconstitute(input.userId),
    );
    const variantContext = {
      campaignKey: TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.FOLLOW_ACCEPTED,
      recipientId: input.userId,
      occurrenceKey: `${input.friendId}:${input.userId}`,
    };
    const message = createFollowAcceptedNotificationMessage({
      translator: this.#dependencies.translator,
      senderName: input.friendName,
      locale,
      variantContext,
    });

    await this.#dependencies.notificationPublisher.execute({
      userId: input.userId,
      type: "FOLLOW_ACCEPTED",
      title: message.title,
      body: message.body,
      copyKey: message.copyKey,
      copyFacts: message.copyFacts,
      friendId: input.friendId,
      campaignKey: variantContext.campaignKey,
      variantId: message.variantId,
    });
    this.#dependencies.logger.log({
      event: NotificationLogEvent.SEND_FOLLOW_ACCEPTED_NOTIFICATION_SENT,
      userId: input.userId,
    });
  }
}
