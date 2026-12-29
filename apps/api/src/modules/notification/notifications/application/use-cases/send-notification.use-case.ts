import { currentJobSignal } from "#api/shared/application/job-cancellation";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishPushDeliveryAfterCommitUseCase } from "../../../push-dispatches/application/use-cases/publish-push-delivery-after-commit.use-case.js";
import {
  PushDispatch,
  type PushDispatchRepositoryPort,
} from "../../../push-dispatches/notification-push-dispatches.public.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import { NotificationId } from "../../domain/notification-id.vo.js";
import { withNotificationCopyRevision } from "../messages/notification-copy-revision.messages.js";
import { DuplicateNotificationError, pushDispatchIdMissing } from "../notifications.errors.js";
import { NotificationLogEvent } from "../notifications.log-events.js";
import type { NotificationCachePort } from "../ports/notification-cache.port.js";
import type { NotificationRepositoryPort } from "../ports/notification.repository.port.js";
import type { InboxNotificationReadModel } from "../read-models/inbox-notification.read-model.js";

interface SendNotificationDependencies {
  readonly notificationRepository: Pick<NotificationRepositoryPort, "createNotification">;
  readonly pushDispatchRepository: Pick<PushDispatchRepositoryPort, "nextIds" | "saveAll">;
  readonly clock: Pick<ClockPort, "now">;
  readonly cache: Pick<NotificationCachePort, "invalidateUnreadCounts">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly afterCommitPublisher: Pick<PublishPushDeliveryAfterCommitUseCase, "execute">;
  readonly logger: Pick<ApplicationLoggerPort, "debug" | "warn">;
}

/** 알림과 push outbox를 한 트랜잭션으로 만들고 부수효과는 커밋 뒤에 시작한다 */
export class SendNotificationUseCase {
  readonly #dependencies: SendNotificationDependencies;

  constructor(dependencies: SendNotificationDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(data: CreateNotificationData): Promise<InboxNotificationReadModel | null> {
    currentJobSignal()?.throwIfAborted();
    try {
      return await this.#dependencies.unitOfWork.run(async () => {
        const notification = await this.#dependencies.notificationRepository.createNotification(
          withNotificationCopyRevision(data),
        );
        const [dispatchId] = await this.#dependencies.pushDispatchRepository.nextIds(1);
        if (dispatchId == null) {
          throw pushDispatchIdMissing();
        }
        const dispatch = PushDispatch.create({
          id: dispatchId,
          notificationId: NotificationId.reconstitute(notification.id),
          recipientId: UserId.reconstitute(data.userId),
          purpose: data.purpose ?? "TRANSACTIONAL",
          campaignKey: data.campaignKey ?? null,
          variantId: data.variantId ?? null,
          deliveryMode: "SINGLE",
          force: false,
          now: this.#dependencies.clock.now(),
        });
        await this.#dependencies.pushDispatchRepository.saveAll([dispatch]);
        this.#registerUnreadCountInvalidation(data.userId);
        this.#dependencies.afterCommitPublisher.execute({ dispatchIds: [dispatch.id.value] });
        return notification;
      });
    } catch (error) {
      if (error instanceof DuplicateNotificationError) {
        this.#dependencies.logger.debug({
          event: NotificationLogEvent.SEND_NOTIFICATION_DUPLICATE_PREVENTED,
          type: data.type,
          userId: data.userId,
        });
        return null;
      }
      throw error;
    }
  }

  #registerUnreadCountInvalidation(userId: string): void {
    this.#dependencies.afterCommit.register(() => {
      this.#dependencies.cache.invalidateUnreadCounts([UserId.reconstitute(userId)]).catch(() => {
        this.#dependencies.logger.warn({
          event: NotificationLogEvent.SEND_NOTIFICATION_UNREAD_CACHE_FAILED,
          userId,
          errorType: "cache-invalidation",
        });
      });
      return Promise.resolve();
    });
  }
}
