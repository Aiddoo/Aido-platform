import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationMilestone } from "../../../shared/domain/notification-milestone.constants.js";
import { NotificationLogEvent } from "../../application/notifications.log-events.js";
import type { NotificationDeduplicationPort } from "../../application/ports/notification-deduplication.port.js";
import type {
  ExistsRecentNotificationQuery,
  ListAlreadyNotifiedUserIdsQuery,
  ListNudgeSuggestedFriendsQuery,
  ListUserIdsNotifiedWithCopyQuery,
  ListWinbackStagesSinceQuery,
  NotificationHistoryReaderPort,
} from "../../application/ports/notification-history.reader.port.js";

interface CachedNotificationHistoryAdapterDependencies {
  readonly notificationDeduplication: Pick<
    NotificationDeduplicationPort,
    "readKnownRecipients" | "warmRecipients"
  >;
  readonly databaseReader: NotificationHistoryReaderPort;
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

// 캐시에 있는 사람은 이미 받은 사람이다. 없는 사람은 커밋 뒤 기록이 빠졌거나 캐시가 비었을 수 있어 DB로 확인하고 캐시를 채운다
export class CachedNotificationHistoryAdapter implements NotificationHistoryReaderPort {
  readonly #dependencies: CachedNotificationHistoryAdapterDependencies;

  constructor(dependencies: CachedNotificationHistoryAdapterDependencies) {
    this.#dependencies = dependencies;
  }

  existsRecentNotification(query: ExistsRecentNotificationQuery): Promise<boolean> {
    return this.#dependencies.databaseReader.existsRecentNotification(query);
  }

  async listAlreadyNotifiedUserIds(params: ListAlreadyNotifiedUserIdsQuery): Promise<Set<string>> {
    // 종류와 날짜만 담은 캐시로는 어느 친구가 완료했는지 구별할 수 없다.
    if (params.friendId != null) {
      return this.#dependencies.databaseReader.listAlreadyNotifiedUserIds(params);
    }

    const knownRecipients = await this.#dependencies.notificationDeduplication.readKnownRecipients(
      params.type,
      params.notificationDate,
      params.userIds,
    );
    const unknownUserIds = params.userIds.filter((userId) => !knownRecipients.has(userId.value));
    if (unknownUserIds.length === 0) {
      return knownRecipients;
    }

    const fromDatabase = await this.#dependencies.databaseReader.listAlreadyNotifiedUserIds({
      ...params,
      userIds: unknownUserIds,
    });
    if (fromDatabase.size === 0) {
      return knownRecipients;
    }
    this.#dependencies.notificationDeduplication
      .warmRecipients(
        params.type,
        params.notificationDate,
        [...fromDatabase].map((userId) => UserId.reconstitute(userId)),
      )
      .catch(() => {
        this.#dependencies.logger.warn({
          event: NotificationLogEvent.NOTIFICATION_HISTORY_WARM_UP_FAILED,
          errorType: "cache-warm-up",
        });
      });
    return new Set([...knownRecipients, ...fromDatabase]);
  }

  // 캐시는 종류와 날짜만 알고 문구는 모른다
  listUserIdsNotifiedWithCopy(
    query: ListUserIdsNotifiedWithCopyQuery,
  ): Promise<ReadonlySet<string>> {
    return this.#dependencies.databaseReader.listUserIdsNotifiedWithCopy(query);
  }

  // 단계·주마다 한 번인 재방문 알림은 배포로 비는 메모리가 아니라 알림 행으로 판단한다
  listWinbackStagesSince(
    query: ListWinbackStagesSinceQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    return this.#dependencies.databaseReader.listWinbackStagesSince(query);
  }

  listNudgeSuggestedFriends(
    query: ListNudgeSuggestedFriendsQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    return this.#dependencies.databaseReader.listNudgeSuggestedFriends(query);
  }

  hasMilestoneNotification(userId: UserId, milestone: NotificationMilestone): Promise<boolean> {
    return this.#dependencies.databaseReader.hasMilestoneNotification(userId, milestone);
  }
}
