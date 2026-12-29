import type { PushDeliveryMode } from "../../../push-dispatches/domain/push-delivery-status.constants.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";

export interface BatchNotificationOptions {
  // 기본 BATCH는 수신 설정이 없는 사람을 건너뛴다. SINGLE은 단건 발행처럼 기본 설정을 적용한다.
  readonly deliveryMode?: PushDeliveryMode;
}

export interface PublishedNotificationBatch {
  readonly count: number;
}

export abstract class NotificationBatchPublisherPort {
  abstract execute(
    items: CreateNotificationData[],
    options?: BatchNotificationOptions,
  ): Promise<PublishedNotificationBatch>;
}
