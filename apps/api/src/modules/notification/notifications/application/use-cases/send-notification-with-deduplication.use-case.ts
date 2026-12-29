import { match } from "ts-pattern";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import { resolveDeduplicationStrategy } from "../../domain/notification-deduplication.domain-service.js";
import { NotificationLockKeys } from "../notifications.lock-keys.js";
import { NotificationLogEvent } from "../notifications.log-events.js";
import type { NotificationHistoryReaderPort } from "../ports/notification-history.reader.port.js";
import type { NotificationRepositoryPort } from "../ports/notification.repository.port.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";
import type { SendNotificationUseCase } from "./send-notification.use-case.js";

interface SendNotificationWithDeduplicationDependencies {
  readonly sendNotification: Pick<SendNotificationUseCase, "execute">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly mutationLock: Pick<MutationLockPort, "acquire">;
  readonly notificationRepository: Pick<NotificationRepositoryPort, "existsForSocialEvent">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "existsRecentNotification"
  >;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "debug">;
}

export class SendNotificationWithDeduplicationUseCase {
  readonly #dependencies: SendNotificationWithDeduplicationDependencies;

  constructor(dependencies: SendNotificationWithDeduplicationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    const strategy = resolveDeduplicationStrategy(data);

    if (strategy == null) {
      return this.#dependencies.sendNotification.execute(data);
    }

    return this.#dependencies.unitOfWork.run(async () => {
      const userId = UserId.reconstitute(data.userId);
      // 잠금을 기다린 뒤 조회해야 앞선 트랜잭션이 커밋한 알림을 볼 수 있다.
      const exists = await match(strategy)
        .with({ kind: "event" }, async ({ event }) => {
          await this.#dependencies.mutationLock.acquire([
            NotificationLockKeys.socialEvent(data.userId, event),
          ]);
          return this.#dependencies.notificationRepository.existsForSocialEvent(userId, event);
        })
        .with({ kind: "recent" }, async ({ friendId, windowMs }) => {
          await this.#dependencies.mutationLock.acquire([
            NotificationLockKeys.recentNotification(data.userId, data.type, friendId),
          ]);
          return this.#dependencies.notificationHistoryReader.existsRecentNotification({
            userId,
            type: data.type,
            since: this.#dependencies.clock.now().subtract({ milliseconds: windowMs }),
            ...(friendId != null && { friendId: UserId.reconstitute(friendId) }),
          });
        })
        .exhaustive();
      if (exists) {
        this.#dependencies.logger.debug({
          event: NotificationLogEvent.SEND_NOTIFICATION_WITH_DEDUPLICATION_DUPLICATE_SKIPPED,
          type: data.type,
          userId: data.userId,
        });
        return null;
      }

      return this.#dependencies.sendNotification.execute(data);
    });
  }
}
