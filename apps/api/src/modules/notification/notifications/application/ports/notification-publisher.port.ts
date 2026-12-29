import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";

export abstract class NotificationPublisherPort {
  // 중복으로 발행을 건너뛰면 null이다.
  abstract execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null>;
}
