import type {
  ActorNotificationRemoverPort,
  DeleteActorNotificationsCommand,
  DeleteActorNotificationsResult,
} from "../ports/actor-notification-cleanup.port.js";
import type { NotificationRepositoryPort } from "../ports/notification.repository.port.js";

interface DeleteActorNotificationsDependencies {
  readonly repository: Pick<NotificationRepositoryPort, "deleteNotificationsByActorId">;
}

export class DeleteActorNotificationsUseCase implements ActorNotificationRemoverPort {
  readonly #dependencies: DeleteActorNotificationsDependencies;

  constructor(dependencies: DeleteActorNotificationsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: DeleteActorNotificationsCommand): Promise<DeleteActorNotificationsResult> {
    const { affectedUserIds } = await this.#dependencies.repository.deleteNotificationsByActorId(
      command.actorId,
    );
    return { affectedUserIds };
  }
}
