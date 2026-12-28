import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PushDispatchRepositoryPort } from "../../../push-dispatches/notification-push-dispatches.public.js";
import { NotificationId } from "../../domain/notification-id.vo.js";
import { NotificationLogEvent } from "../notifications.log-events.js";
import type { NotificationCachePort } from "../ports/notification-cache.port.js";
import type { NotificationRepositoryPort } from "../ports/notification.repository.port.js";

export interface MarkNotificationOpenedCommand {
  readonly userId: string;
  readonly notificationId: number;
}

export interface MarkNotificationOpenedDependencies {
  readonly notificationRepository: Pick<NotificationRepositoryPort, "findByIdForUpdate" | "save">;
  readonly pushDispatchRepository: Pick<PushDispatchRepositoryPort, "markOpenedByNotificationId">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly cache: Pick<NotificationCachePort, "invalidateUnreadCounts">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

// 푸시 탭은 재시도될 수 있어 처음 연 기록만 남기고, 남의 알림·없는 알림도 오류 없이 false다
export class MarkNotificationOpenedUseCase {
  readonly #dependencies: MarkNotificationOpenedDependencies;

  constructor(dependencies: MarkNotificationOpenedDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: MarkNotificationOpenedCommand): Promise<boolean> {
    const { cache, logger, unitOfWork } = this.#dependencies;
    const userId = UserId.reconstitute(command.userId);
    const notificationId = NotificationId.reconstitute(command.notificationId);
    const isOpened = await unitOfWork.run(() => this.#open(notificationId, userId));
    if (isOpened) {
      await cache.invalidateUnreadCounts([userId]);
      logger.log({
        event: NotificationLogEvent.PUSH_OPENED,
        userId: command.userId,
        notificationId: command.notificationId,
      });
    }
    return isOpened;
  }

  async #open(notificationId: NotificationId, userId: UserId): Promise<boolean> {
    const { notificationRepository, pushDispatchRepository, clock } = this.#dependencies;
    const notification = await notificationRepository.findByIdForUpdate(notificationId);
    if (notification == null || !notification.userId.equals(userId)) {
      return false;
    }
    const now = clock.now();
    if (!notification.open(now)) {
      return false;
    }
    await notificationRepository.save(notification);
    await pushDispatchRepository.markOpenedByNotificationId(notificationId, now);
    return true;
  }
}
