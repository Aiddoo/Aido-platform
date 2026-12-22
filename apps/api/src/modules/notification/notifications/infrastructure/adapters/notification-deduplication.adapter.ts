import { Injectable } from "@nestjs/common";
import { groupBy } from "es-toolkit";

import { DedupProviderPort } from "#api/platform/dedup/dedup-provider.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";
import type {
  NotificationDeduplicationPort,
  NotificationDeduplicationEntry,
} from "../../application/ports/notification-deduplication.port.js";
import {
  NOTIFICATION_DEDUPLICATION_TTL_MS,
  notificationDeduplicationKey,
} from "../cache/notification-deduplication.keyspace.js";

@Injectable()
export class NotificationDeduplicationAdapter implements NotificationDeduplicationPort {
  readonly #dedupProvider: DedupProviderPort;

  constructor(dedupProvider: DedupProviderPort) {
    this.#dedupProvider = dedupProvider;
  }

  async recordNotifiedUsers(records: NotificationDeduplicationEntry[]): Promise<void> {
    const recordsByKey = groupBy(records, (record) =>
      notificationDeduplicationKey(record.type, record.notificationDate),
    );

    await Promise.all(
      Object.entries(recordsByKey).map(([key, keyRecords]) =>
        this.#dedupProvider.addMembers(
          key,
          keyRecords.map((record) => record.userId.value),
          NOTIFICATION_DEDUPLICATION_TTL_MS,
        ),
      ),
    );
  }

  readKnownRecipients(
    type: NotificationType,
    notificationDate: Temporal.PlainDate,
    userIds: readonly UserId[],
  ): Promise<Set<string>> {
    return this.#dedupProvider.filterMembers(
      notificationDeduplicationKey(type, notificationDate),
      userIds.map((userId) => userId.value),
    );
  }

  warmRecipients(
    type: NotificationType,
    notificationDate: Temporal.PlainDate,
    userIds: readonly UserId[],
  ): Promise<void> {
    return this.#dedupProvider.addMembers(
      notificationDeduplicationKey(type, notificationDate),
      userIds.map((userId) => userId.value),
      NOTIFICATION_DEDUPLICATION_TTL_MS,
    );
  }
}
