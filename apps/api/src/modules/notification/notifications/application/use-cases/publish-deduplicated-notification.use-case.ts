import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";
import type { AttachTodoTargetsUseCase } from "./attach-todo-targets.use-case.js";
import type { SendNotificationWithDeduplicationUseCase } from "./send-notification-with-deduplication.use-case.js";

interface PublishDeduplicatedNotificationDependencies {
  readonly sendNotificationWithDeduplication: Pick<
    SendNotificationWithDeduplicationUseCase,
    "execute"
  >;
  readonly attachTodoTargets: Pick<AttachTodoTargetsUseCase, "execute">;
}

export class PublishDeduplicatedNotificationUseCase {
  readonly #dependencies: PublishDeduplicatedNotificationDependencies;

  constructor(dependencies: PublishDeduplicatedNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    const [withTarget] = await this.#dependencies.attachTodoTargets.execute([data]);
    return this.#dependencies.sendNotificationWithDeduplication.execute(withTarget ?? data);
  }
}
