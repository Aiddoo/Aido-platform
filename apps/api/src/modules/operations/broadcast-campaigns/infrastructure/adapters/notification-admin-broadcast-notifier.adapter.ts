import { Injectable } from "@nestjs/common";

import { NotificationBatchPublisherPort } from "#api/modules/notification/notifications/notification-notifications.public";

import { AdminBroadcastNotifierPort } from "../../application/ports/admin-broadcast-notifier.port.js";
import type { BroadcastMessageReadModel } from "../../application/read-models/broadcast-message.read-model.js";

@Injectable()
export class NotificationAdminBroadcastNotifierAdapter extends AdminBroadcastNotifierPort {
  readonly #publisher: NotificationBatchPublisherPort;

  constructor(publisher: NotificationBatchPublisherPort) {
    super();
    this.#publisher = publisher;
  }

  sendBatch(messages: readonly BroadcastMessageReadModel[]): Promise<{ count: number }> {
    return this.#publisher.execute([...messages]);
  }
}
