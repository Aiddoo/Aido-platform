import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";

import { NotificationLogEvent } from "../notifications.log-events.js";
import type {
  InvalidateRecipientUnreadCountsCommand,
  RecipientUnreadCountInvalidatorPort,
} from "../ports/actor-notification-cleanup.port.js";
import type { NotificationCachePort } from "../ports/notification-cache.port.js";

interface InvalidateRecipientUnreadCountsDependencies {
  readonly cache: Pick<NotificationCachePort, "invalidateUnreadCounts">;
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

/** 끝난 계정 삭제를 캐시 장애 때문에 실패로 보고하지 않도록 수신자 캐시만 따로 정리한다 */
export class InvalidateRecipientUnreadCountsUseCase implements RecipientUnreadCountInvalidatorPort {
  readonly #dependencies: InvalidateRecipientUnreadCountsDependencies;

  constructor(dependencies: InvalidateRecipientUnreadCountsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: InvalidateRecipientUnreadCountsCommand): Promise<void> {
    const { cache, logger } = this.#dependencies;
    if (command.userIds.length === 0) {
      return;
    }
    try {
      await cache.invalidateUnreadCounts(command.userIds);
    } catch {
      logger.warn({
        event: NotificationLogEvent.NOTIFICATION_ACCOUNT_CLEANUP_CACHE_SETTLE_FAILED,
        count: command.userIds.length,
        errorType: "cache-invalidation",
      });
    }
  }
}
