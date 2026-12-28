import { type SupportedLocale } from "@aido/api/vocabulary";
import { Inject, Injectable } from "@nestjs/common";
import { match } from "ts-pattern";

import {
  NotificationEventQueuePort,
  SentNudgeId,
} from "#api/modules/notification/notifications/notification-notifications-queries.public";
import {
  type CreateNotificationData,
  createNudgeReplyNotificationMessage,
  createNudgeThanksNotificationMessage,
  PublishNotificationBatchUseCase,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import { NotificationRecipientLocaleReaderPort } from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

import {
  type NudgeInteractionNotification,
  NudgeNotifierPort,
  type NudgeSentNotification,
} from "../../application/ports/nudge-notifier.port.js";

@Injectable()
export class NudgeNotifierAdapter extends NudgeNotifierPort {
  readonly #notificationEventQueue: NotificationEventQueuePort;
  readonly #notificationPublisher: PublishNotificationUseCase;
  readonly #notificationBatchPublisher: PublishNotificationBatchUseCase;
  readonly #notificationRecipientLocaleReader: NotificationRecipientLocaleReaderPort;
  readonly #translator: MessageTranslatorPort;

  constructor(
    notificationEventQueue: NotificationEventQueuePort,
    notificationPublisher: PublishNotificationUseCase,
    notificationBatchPublisher: PublishNotificationBatchUseCase,
    @Inject(NotificationRecipientLocaleReaderPort)
    notificationRecipientLocaleReader: NotificationRecipientLocaleReaderPort,
    translator: MessageTranslatorPort,
  ) {
    super();
    this.#translator = translator;
    this.#notificationEventQueue = notificationEventQueue;
    this.#notificationPublisher = notificationPublisher;
    this.#notificationBatchPublisher = notificationBatchPublisher;
    this.#notificationRecipientLocaleReader = notificationRecipientLocaleReader;
  }

  notifyNudgeSent(notification: NudgeSentNotification): Promise<void> {
    return this.#notificationEventQueue.enqueueNudgeSent({
      nudgeId: SentNudgeId.reconstitute(notification.nudgeId.value),
      senderId: notification.senderId,
      receiverId: notification.receiverId,
      senderName: notification.senderName,
      todoId: notification.todoId,
      todoTitle: notification.todoTitle,
      message: notification.message,
    });
  }

  async recordInteraction(notification: NudgeInteractionNotification): Promise<void> {
    const locale = await this.#notificationRecipientLocaleReader.getLocale(
      notification.recipientId,
    );
    await this.#notificationPublisher.execute(this.#toNotificationData(notification, locale));
  }

  async recordInteractions(notifications: readonly NudgeInteractionNotification[]): Promise<void> {
    if (notifications.length === 0) {
      return;
    }
    const localeOf = await this.#notificationRecipientLocaleReader.getLocales(
      notifications.map((notification) => notification.recipientId),
    );
    await this.#notificationBatchPublisher.execute(
      notifications.map((notification) =>
        this.#toNotificationData(notification, localeOf(notification.recipientId.value)),
      ),
    );
  }

  #toNotificationData(
    payload: NudgeInteractionNotification,
    locale: SupportedLocale,
  ): CreateNotificationData {
    const type = payload.kind === "reply" ? "NUDGE_REPLIED" : "NUDGE_THANKED";
    const campaignKey = TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY[type];
    const copyInput = {
      translator: this.#translator,
      senderName: payload.actorName,
      todoTitle: payload.todoTitle,
      locale,
      variantContext: {
        campaignKey,
        recipientId: payload.recipientId.value,
        occurrenceKey: String(payload.nudgeId.value),
      },
    };
    const message = match(payload)
      .with({ kind: "reply" }, (reply) =>
        createNudgeReplyNotificationMessage({ ...copyInput, replyKind: reply.replyKind }),
      )
      .with({ kind: "thanks" }, () => createNudgeThanksNotificationMessage(copyInput))
      .exhaustive();
    return {
      userId: payload.recipientId.value,
      type,
      title: message.title,
      body: message.body,
      nudgeId: payload.nudgeId.value,
      todoId: payload.todoId.value,
      friendId: payload.actorId.value,
      campaignKey,
      variantId: message.variantId,
    };
  }
}
