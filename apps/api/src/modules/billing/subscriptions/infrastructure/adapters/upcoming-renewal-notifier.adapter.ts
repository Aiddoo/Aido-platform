import { NOTICE_DEEP_LINK_PATH, NOTIFICATION_ACTION_TYPE } from "@aido/api/vocabulary";
import { Inject, Injectable } from "@nestjs/common";

import {
  createPremiumRenewalUpcomingNotificationMessage,
  PublishNotificationBatchUseCase,
  SCHEDULER_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import { NotificationRecipientReaderPort } from "#api/modules/notification/push-dispatches/notification-push-dispatches.public";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { instantToDate } from "#api/shared/domain/time/instant";

import type { UpcomingRenewalNotifierPort } from "../../application/ports/upcoming-renewal-notifier.port.js";
import type { UpcomingRenewalNotice } from "../../domain/upcoming-renewal-notice.entity.js";

@Injectable()
export class UpcomingRenewalNotifierAdapter implements UpcomingRenewalNotifierPort {
  readonly #notificationPublisher: PublishNotificationBatchUseCase;
  readonly #recipientReader: NotificationRecipientReaderPort;
  readonly #translator: MessageTranslatorPort;

  constructor(
    notificationPublisher: PublishNotificationBatchUseCase,
    @Inject(NotificationRecipientReaderPort)
    recipientReader: NotificationRecipientReaderPort,
    translator: MessageTranslatorPort,
  ) {
    this.#translator = translator;
    this.#notificationPublisher = notificationPublisher;
    this.#recipientReader = recipientReader;
  }

  async notify(notices: readonly UpcomingRenewalNotice[], now: Temporal.Instant): Promise<void> {
    if (notices.length === 0) {
      return;
    }
    const userIds = notices.map((notice) => notice.userId);
    const recipientOf = await this.#recipientReader.getRecipientLookup(userIds);
    await this.#notificationPublisher.execute(
      notices.map((notice) => {
        const { locale, timezone } = recipientOf(notice.userId);
        const message = createPremiumRenewalUpcomingNotificationMessage({
          translator: this.#translator,
          locale,
          timezone: timezone.value,
          renewsAt: instantToDate(notice.expiresAt),
          now: instantToDate(now),
          variantContext: {
            campaignKey: SCHEDULER_CAMPAIGN_KEY.PREMIUM_RENEWAL_UPCOMING,
            recipientId: notice.userId.value,
            // 문자열은 배포 전 안내와 같은 변형 배정을 유지하려고 만료 시각 ms를 쓴다
            occurrenceKey: `${notice.id.value}:${notice.expiresAt.epochMilliseconds}`,
          },
        });
        return {
          userId: notice.userId.value,
          type: "PREMIUM_RENEWAL_UPCOMING",
          title: message.title,
          body: message.body,
          // 다음 결제 예정은 거래 정보라 광고성 동의 없이 보낸다
          purpose: "TRANSACTIONAL",
          campaignKey: SCHEDULER_CAMPAIGN_KEY.PREMIUM_RENEWAL_UPCOMING,
          variantId: message.variantId,
          // 앱에는 SYSTEM_NOTICE로 가므로 1.13.0+ 앱이 이 경로로 구독 화면을 연다
          action: {
            type: NOTIFICATION_ACTION_TYPE.DEEP_LINK,
            url: NOTICE_DEEP_LINK_PATH.SUBSCRIPTION,
          },
          metadata: { subscriptionId: notice.id.value },
        };
      }),
    );
  }
}
