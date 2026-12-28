import { Inject, Injectable } from "@nestjs/common";

import {
  createInviteJoinedNotificationMessage,
  createInviteProgressNotificationMessage,
  createInviteQualifyReminderNotificationMessage,
  createInviteRewardedNotificationMessage,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import {
  NotificationRecipientLocaleReaderPort,
  PushQuietHoursReaderPort,
} from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type InviteJoinedNotification,
  InviteNotifierPort,
  type InviteProgressNotification,
  type InviteQualifyReminderNotification,
  type InviteRewardedNotification,
} from "../../application/ports/invite-notifier.port.js";

@Injectable()
export class InviteNotifierAdapter extends InviteNotifierPort {
  readonly #notificationPublisher: PublishNotificationUseCase;
  readonly #localeReader: NotificationRecipientLocaleReaderPort;
  readonly #quietHoursReader: PushQuietHoursReaderPort;
  readonly #translator: MessageTranslatorPort;

  constructor(
    notificationPublisher: PublishNotificationUseCase,
    @Inject(NotificationRecipientLocaleReaderPort)
    localeReader: NotificationRecipientLocaleReaderPort,
    @Inject(PushQuietHoursReaderPort)
    quietHoursReader: PushQuietHoursReaderPort,
    translator: MessageTranslatorPort,
  ) {
    super();
    this.#translator = translator;
    this.#notificationPublisher = notificationPublisher;
    this.#localeReader = localeReader;
    this.#quietHoursReader = quietHoursReader;
  }

  async notifyInviteJoined(notification: InviteJoinedNotification): Promise<void> {
    const campaignKey = TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.INVITE_JOINED;
    const message = createInviteJoinedNotificationMessage({
      translator: this.#translator,
      inviteeName: notification.inviteeName,
      locale: await this.#localeReader.getLocale(notification.inviterId),
      variantContext: {
        campaignKey,
        recipientId: notification.inviterId.value,
        occurrenceKey: notification.redemptionId.value,
      },
    });
    await this.#notificationPublisher.execute({
      userId: notification.inviterId.value,
      type: "INVITE_JOINED",
      title: message.title,
      body: message.body,
      metadata: { redemptionId: notification.redemptionId.value },
      campaignKey,
      variantId: message.variantId,
    });
  }

  async notifyInviteRewarded(notification: InviteRewardedNotification): Promise<void> {
    const campaignKey = TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.INVITE_REWARDED;
    const message = createInviteRewardedNotificationMessage({
      translator: this.#translator,
      premiumDays: notification.premiumDays,
      friendSlots: notification.friendSlots,
      locale: await this.#localeReader.getLocale(notification.recipientId),
      variantContext: {
        campaignKey,
        recipientId: notification.recipientId.value,
        occurrenceKey: notification.redemptionId.value,
      },
    });
    await this.#notificationPublisher.execute({
      userId: notification.recipientId.value,
      type: "INVITE_REWARDED",
      title: message.title,
      body: message.body,
      metadata: { redemptionId: notification.redemptionId.value },
      campaignKey,
      variantId: message.variantId,
    });
  }

  async notifyInviteProgress(notification: InviteProgressNotification): Promise<void> {
    const campaignKey = TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.INVITE_PROGRESS;
    const message = createInviteProgressNotificationMessage({
      translator: this.#translator,
      inviteeName: notification.inviteeName,
      locale: await this.#localeReader.getLocale(notification.inviterId),
      variantContext: {
        campaignKey,
        recipientId: notification.inviterId.value,
        occurrenceKey: notification.redemptionId.value,
      },
    });
    await this.#notificationPublisher.execute({
      userId: notification.inviterId.value,
      type: "INVITE_PROGRESS",
      title: message.title,
      body: message.body,
      metadata: { redemptionId: notification.redemptionId.value },
      campaignKey,
      variantId: message.variantId,
    });
  }

  async notifyQualifyReminder(notification: InviteQualifyReminderNotification): Promise<void> {
    const campaignKey = TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.INVITE_QUALIFY_REMINDER;
    const message = createInviteQualifyReminderNotificationMessage({
      translator: this.#translator,
      inviterName: notification.inviterName,
      locale: await this.#localeReader.getLocale(notification.inviteeId),
      variantContext: {
        campaignKey,
        recipientId: notification.inviteeId.value,
        occurrenceKey: notification.redemptionId.value,
      },
    });
    await this.#notificationPublisher.execute({
      userId: notification.inviteeId.value,
      type: "INVITE_QUALIFY_REMINDER",
      title: message.title,
      body: message.body,
      metadata: { redemptionId: notification.redemptionId.value },
      // 사용자가 한 행동의 결과가 아니라 사용 시작을 권하는 알림이라 수신 동의·야간·하루 한도를 따른다
      purpose: "ENGAGEMENT",
      campaignKey,
      variantId: message.variantId,
    });
  }

  async isInQuietHours(userId: UserId, at: Temporal.Instant): Promise<boolean> {
    const quietUserIds = await this.#quietHoursReader.listUsersInQuietHours([userId], at);
    return quietUserIds.has(userId.value);
  }
}
