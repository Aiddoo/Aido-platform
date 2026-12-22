import {
  NotificationDeduplicationPort,
  type NotificationDeduplicationEntry,
} from "#api/modules/notification/notifications/application/ports/notification-deduplication.port";
import type { NotificationType } from "#api/modules/notification/shared/domain/notification-type.constants";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

function keyOf(type: NotificationType, notificationDate: Temporal.PlainDate): string {
  return `${type}:${notificationDate.toString()}`;
}

// Redis 어댑터처럼 (타입, 날짜)마다 기록한 사람만 준다. 기록이 없으면 빈 집합이다
export class InMemoryNotificationDeduplication extends NotificationDeduplicationPort {
  readonly #notifiedByKey = new Map<string, Set<string>>();
  failWarmUp = false;

  async recordNotifiedUsers(records: NotificationDeduplicationEntry[]): Promise<void> {
    for (const record of records) {
      this.#add(keyOf(record.type, record.notificationDate), [record.userId.value]);
    }
  }

  async readKnownRecipients(
    type: NotificationType,
    notificationDate: Temporal.PlainDate,
    userIds: readonly UserId[],
  ): Promise<Set<string>> {
    const notified = this.#notifiedByKey.get(keyOf(type, notificationDate)) ?? new Set<string>();
    return new Set(userIds.map((userId) => userId.value).filter((userId) => notified.has(userId)));
  }

  async warmRecipients(
    type: NotificationType,
    notificationDate: Temporal.PlainDate,
    userIds: readonly UserId[],
  ): Promise<void> {
    if (this.failWarmUp) {
      throw new Error("synthetic dedup warm-up failure");
    }
    this.#add(
      keyOf(type, notificationDate),
      userIds.map((userId) => userId.value),
    );
  }

  #add(key: string, userIds: readonly string[]): void {
    const notified = this.#notifiedByKey.get(key) ?? new Set<string>();
    for (const userId of userIds) {
      notified.add(userId);
    }
    this.#notifiedByKey.set(key, notified);
  }
}
