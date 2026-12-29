import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type {
  BatchNotificationOptions,
  NotificationBatchPublisherPort,
  PublishedNotificationBatch,
} from "../ports/notification-batch-publisher.port.js";
import type { AttachTodoTargetsUseCase } from "./attach-todo-targets.use-case.js";
import type { SendBatchNotificationUseCase } from "./send-batch-notification.use-case.js";

interface PublishNotificationBatchDependencies {
  readonly sendBatchNotification: Pick<SendBatchNotificationUseCase, "execute">;
  readonly attachTodoTargets: Pick<AttachTodoTargetsUseCase, "execute">;
}

export class PublishNotificationBatchUseCase implements NotificationBatchPublisherPort {
  readonly #dependencies: PublishNotificationBatchDependencies;

  constructor(dependencies: PublishNotificationBatchDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    items: CreateNotificationData[],
    options: BatchNotificationOptions = {},
  ): Promise<PublishedNotificationBatch> {
    return this.#dependencies.sendBatchNotification.execute(
      await this.#dependencies.attachTodoTargets.execute(items),
      options,
    );
  }
}
