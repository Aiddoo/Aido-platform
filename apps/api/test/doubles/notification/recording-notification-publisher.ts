import type {
  BatchNotificationOptions,
  PublishedNotificationBatch,
} from "#api/modules/notification/notifications/application/ports/notification-batch-publisher.port";
import type { InboxNotificationReadModel } from "#api/modules/notification/notifications/application/read-models/inbox-notification.read-model";
import type { PublishDeduplicatedNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/publish-deduplicated-notification.use-case";
import type {
  CreateNotificationData,
  NotificationBatchPublisherPort,
  NotificationPublisherPort,
} from "#api/modules/notification/notifications/notification-notifications.public";

type PublishMode = "single" | "deduplicated" | "batch";

interface PublishedNotification {
  readonly mode: PublishMode;
  readonly data: CreateNotificationData;
}

// 세 발행 UseCase 자리에 끼우고 발행한 알림을 경로와 함께 한 목록에 남긴다. failWith를 두면 발행이 그 오류로 실패한다
export class RecordingNotificationPublisher {
  readonly published: PublishedNotification[] = [];
  readonly batchOptions: BatchNotificationOptions[] = [];
  failWith: Error | null = null;

  readonly single: NotificationPublisherPort = {
    execute: (data) => this.publishSingle(data),
  };

  readonly deduplicated: Pick<PublishDeduplicatedNotificationUseCase, "execute"> = {
    execute: async (data) => {
      this.#record("deduplicated", [data]);
      return null;
    },
  };

  readonly batch: NotificationBatchPublisherPort = {
    execute: (items, options) => this.publishBatch(items, options),
  };

  // 실패를 흉내 내는 spec이 단건·묶음 발행만 바꿔 끼운다
  async publishSingle(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    this.#record("single", [data]);
    return null;
  }

  async publishBatch(
    items: CreateNotificationData[],
    options: BatchNotificationOptions = {},
  ): Promise<PublishedNotificationBatch> {
    this.#record("batch", items);
    this.batchOptions.push(options);
    return { count: items.length };
  }

  #record(mode: PublishMode, items: readonly CreateNotificationData[]): void {
    if (this.failWith != null) {
      throw this.failWith;
    }
    this.published.push(...items.map((data) => ({ mode, data })));
  }
}
