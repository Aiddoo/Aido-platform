import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { NotificationPublisherPort } from "../ports/notification-publisher.port.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";
import type { AttachTodoTargetsUseCase } from "./attach-todo-targets.use-case.js";
import type { SendNotificationUseCase } from "./send-notification.use-case.js";

interface PublishNotificationDependencies {
  readonly sendNotification: Pick<SendNotificationUseCase, "execute">;
  readonly attachTodoTargets: Pick<AttachTodoTargetsUseCase, "execute">;
}

export class PublishNotificationUseCase implements NotificationPublisherPort {
  readonly #dependencies: PublishNotificationDependencies;

  constructor(dependencies: PublishNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    const [withTarget] = await this.#dependencies.attachTodoTargets.execute([data]);
    return this.#dependencies.sendNotification.execute(withTarget ?? data);
  }
}
