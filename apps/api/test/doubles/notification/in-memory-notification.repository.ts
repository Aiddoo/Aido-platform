import { isPlainObject, uniq } from "es-toolkit";
import { match } from "ts-pattern";

import { duplicateNotification } from "#api/modules/notification/notifications/application/notifications.errors";
import type {
  ExistsRecentNotificationQuery,
  ListAlreadyNotifiedUserIdsQuery,
  ListNudgeSuggestedFriendsQuery,
  ListUserIdsNotifiedWithCopyQuery,
  ListWinbackStagesSinceQuery,
  NotificationHistoryReaderPort,
} from "#api/modules/notification/notifications/application/ports/notification-history.reader.port";
import type {
  ListInboxNotificationsQuery,
  NotificationInboxReaderPort,
} from "#api/modules/notification/notifications/application/ports/notification-inbox.reader.port";
import {
  type DeletedNotificationHistory,
  NotificationRepositoryPort,
} from "#api/modules/notification/notifications/application/ports/notification.repository.port";
import type { UnreadNotificationCountReaderPort } from "#api/modules/notification/notifications/application/ports/unread-notification-count.reader.port";
import type {
  InboxNotificationItemReadModel,
  InboxNotificationReadModel,
  NotificationSenderReadModel,
} from "#api/modules/notification/notifications/application/read-models/inbox-notification.read-model";
import {
  nudgeSource,
  type SocialNotificationEvent,
} from "#api/modules/notification/notifications/domain/notification-deduplication.domain-service";
import type { NotificationId } from "#api/modules/notification/notifications/domain/notification-id.vo";
import { FRIEND_SENT_NOTIFICATION_TYPES } from "#api/modules/notification/notifications/domain/notification-sender.constants";
import { Notification } from "#api/modules/notification/notifications/domain/notification.aggregate";
import type { CreateNotificationData } from "#api/modules/notification/shared/domain/notification-draft.constants";
import {
  MILESTONE_NOTIFICATION_TYPE,
  type NotificationMilestone,
} from "#api/modules/notification/shared/domain/notification-milestone.constants";
import type { NotificationType } from "#api/modules/notification/shared/domain/notification-type.constants";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";

// Drizzle 저장소와 같은 순서(createdAt·id 내림차순)로 나열한다
function compareListOrder(
  left: InboxNotificationReadModel,
  right: InboxNotificationReadModel,
): number {
  return Temporal.Instant.compare(right.createdAt, left.createdAt) || right.id - left.id;
}

function isOfTypes(
  row: InboxNotificationReadModel,
  types: readonly NotificationType[] | undefined,
) {
  return types == null || types.includes(row.type);
}

function metadataField(row: InboxNotificationReadModel, key: string): unknown {
  return isPlainObject(row.metadata) ? row.metadata[key] : undefined;
}

function isMilestoneNotification(row: InboxNotificationReadModel): boolean {
  return row.type === MILESTONE_NOTIFICATION_TYPE && metadataField(row, "milestone") != null;
}

// Notification_todo_reminder_occurrence_dedup 유니크 인덱스와 같은 키다
function reminderOccurrenceKeyOf(
  row: InboxNotificationReadModel,
  occurrenceKey: string | null | undefined,
): string | null {
  if (row.type !== "TODO_REMINDER" || row.todoId == null) {
    return null;
  }
  return JSON.stringify([row.todoId, metadataField(row, "stage") ?? null, occurrenceKey ?? ""]);
}

// 알림함 행과 같은 모양으로 저장해 쓰기 뒤 목록·미읽음 수·이력을 그대로 읽어 볼 수 있게 한다
export class InMemoryNotificationRepository
  extends NotificationRepositoryPort
  implements
    NotificationInboxReaderPort,
    NotificationHistoryReaderPort,
    UnreadNotificationCountReaderPort
{
  // 알림함 줄에 붙일 사용자. id로 찾는다
  readonly users = new Map<string, NotificationSenderReadModel>();
  readonly #rows = new Map<number, InboxNotificationReadModel>();
  readonly #reminderOccurrenceKeys = new Set<string>();
  readonly #now: () => Date;
  #sequence: number;

  constructor(
    rows: readonly InboxNotificationReadModel[] = [],
    now: () => Date = () => new Date(),
  ) {
    super();
    for (const row of rows) {
      this.#rows.set(row.id, row);
    }
    this.#sequence = Math.max(0, ...this.#rows.keys());
    this.#now = now;
  }

  get size(): number {
    return this.#rows.size;
  }

  rowOf(id: number): InboxNotificationReadModel | undefined {
    return this.#rows.get(id);
  }

  rows(): InboxNotificationReadModel[] {
    return [...this.#rows.values()].toSorted((left, right) => left.id - right.id);
  }

  async findById(notificationId: NotificationId): Promise<Notification | null> {
    const row = this.#rows.get(notificationId.value);
    if (row == null) {
      return null;
    }
    return Notification.reconstitute({
      id: row.id,
      userId: row.userId,
      type: row.type,
      title: row.title,
      body: row.body,
      copyKey: row.copyKey,
      copyFacts: isPlainObject(row.copyFacts) ? row.copyFacts : null,
      isRead: row.isRead,
      readAt: row.readAt,
      openedAt: row.openedAt,
      createdAt: row.createdAt,
    });
  }

  async findByIdForUpdate(notificationId: NotificationId): Promise<Notification | null> {
    return this.findById(notificationId);
  }

  async existsForSocialEvent(userId: UserId, event: SocialNotificationEvent): Promise<boolean> {
    return [...this.#rows.values()].some(
      (row) =>
        row.userId === userId.value &&
        match(event.source)
          .with("cheer", () => row.type === "CHEER_RECEIVED" && row.cheerId === event.id.value)
          .with(
            "todo-nudge",
            "reminder-nudge",
            (source) =>
              row.type === "NUDGE_RECEIVED" &&
              row.nudgeId === event.id.value &&
              nudgeSource(row.todoId) === source,
          )
          .exhaustive(),
    );
  }

  async findInboxNotification(
    notificationId: NotificationId,
  ): Promise<InboxNotificationReadModel | null> {
    return this.#rows.get(notificationId.value) ?? null;
  }

  async createNotification(data: CreateNotificationData): Promise<InboxNotificationReadModel> {
    const created = this.#insert(data);
    if (created == null) {
      throw duplicateNotification();
    }
    return created;
  }

  async createManyNotificationsAndReturn(
    dataList: CreateNotificationData[],
  ): Promise<InboxNotificationReadModel[]> {
    const created: InboxNotificationReadModel[] = [];
    for (const data of dataList) {
      const row = this.#insert(data);
      if (row != null) {
        created.push(row);
      }
    }
    return created;
  }

  async save(notification: Notification): Promise<boolean> {
    const { id, userId, isRead, readAt, openedAt } = notification.toPrimitives();
    const row = this.#rows.get(id);
    if (row == null || row.userId !== userId) {
      return false;
    }
    const isAlreadySaved = openedAt == null ? row.isRead : row.openedAt != null;
    if (isAlreadySaved) {
      return false;
    }
    this.#rows.set(id, { ...row, isRead, readAt, openedAt });
    return true;
  }

  async markAllAsRead(
    user: UserId,
    types: readonly NotificationType[] | undefined,
    now: Temporal.Instant,
  ): Promise<{ count: number }> {
    const userId = user.value;
    const targets = [...this.#rows.values()].filter(
      (row) => row.userId === userId && !row.isRead && isOfTypes(row, types),
    );
    for (const row of targets) {
      this.#rows.set(row.id, { ...row, isRead: true, readAt: now });
    }
    return { count: targets.length };
  }

  async deleteNotificationsByActorId(
    actor: UserId,
  ): Promise<{ count: number; affectedUserIds: UserId[] }> {
    const actorId = actor.value;
    const deleted = [...this.#rows.values()].filter(
      (row) => row.friendId === actorId || metadataField(row, "senderId") === actorId,
    );
    for (const row of deleted) {
      this.#rows.delete(row.id);
    }
    return {
      count: deleted.length,
      affectedUserIds: uniq(deleted.map((row) => row.userId)).map((userId) =>
        UserId.reconstitute(userId),
      ),
    };
  }

  async deleteCreatedBefore(query: {
    readonly createdBefore: Temporal.Instant;
    readonly createdFrom: Temporal.Instant | null;
    readonly limit: number;
  }): Promise<DeletedNotificationHistory> {
    const { createdBefore, createdFrom } = query;
    const deleted = [...this.#rows.values()]
      .filter(
        (row) =>
          Temporal.Instant.compare(row.createdAt, createdBefore) < 0 &&
          (createdFrom == null || Temporal.Instant.compare(createdFrom, row.createdAt) <= 0) &&
          !isMilestoneNotification(row),
      )
      .toSorted(
        (left, right) =>
          Temporal.Instant.compare(left.createdAt, right.createdAt) || left.id - right.id,
      )
      .slice(0, query.limit);
    for (const row of deleted) {
      this.#rows.delete(row.id);
    }
    return {
      deletedCount: deleted.length,
      lastCreatedAt: deleted.at(-1)?.createdAt ?? null,
      unreadOwnerIds: uniq(deleted.filter((row) => !row.isRead).map((row) => row.userId)).map(
        (userId) => UserId.reconstitute(userId),
      ),
    };
  }

  async listByUser(query: ListInboxNotificationsQuery): Promise<InboxNotificationItemReadModel[]> {
    const page = this.#listPage(query);
    return page.map((row) => ({ ...row, sender: this.#senderOf(row) }));
  }

  #senderOf(row: InboxNotificationReadModel): NotificationSenderReadModel | null {
    if (!isOfTypes(row, FRIEND_SENT_NOTIFICATION_TYPES)) {
      return null;
    }
    const senderId = row.friendId ?? metadataField(row, "senderId");
    return typeof senderId === "string" ? (this.users.get(senderId) ?? null) : null;
  }

  #listPage(query: ListInboxNotificationsQuery): InboxNotificationReadModel[] {
    const visible = [...this.#rows.values()]
      .filter(
        (row) =>
          row.userId === query.userId.value &&
          (!query.unreadOnly || !row.isRead) &&
          isOfTypes(row, query.types),
      )
      .toSorted(compareListOrder);
    if (query.afterNotificationId == null) {
      return visible.slice(0, query.limit);
    }
    const anchor = this.#rows.get(query.afterNotificationId.value);
    if (anchor?.userId !== query.userId.value) {
      return [];
    }
    return visible.filter((row) => compareListOrder(anchor, row) < 0).slice(0, query.limit);
  }

  async countUnread(user: UserId, types?: readonly NotificationType[]): Promise<number> {
    const userId = user.value;
    return [...this.#rows.values()].filter(
      (row) => row.userId === userId && !row.isRead && isOfTypes(row, types),
    ).length;
  }

  async countUnreadByUsers(
    users: readonly UserId[],
    types?: readonly NotificationType[],
  ): Promise<ReadonlyMap<string, number>> {
    const counts = new Map<string, number>();
    for (const user of users) {
      const unread = await this.countUnread(user, types);
      if (unread > 0) {
        counts.set(user.value, unread);
      }
    }
    return counts;
  }

  async existsRecentNotification(query: ExistsRecentNotificationQuery): Promise<boolean> {
    return [...this.#rows.values()].some(
      (row) =>
        row.userId === query.userId.value &&
        row.type === query.type &&
        Temporal.Instant.compare(row.createdAt, query.since) >= 0 &&
        (query.friendId == null || row.friendId === query.friendId.value) &&
        (query.todoId == null || row.todoId === query.todoId.value),
    );
  }

  async listAlreadyNotifiedUserIds(query: ListAlreadyNotifiedUserIdsQuery): Promise<Set<string>> {
    const { notificationDate } = query;
    return new Set(
      [...this.#rows.values()]
        .filter(
          (row) =>
            query.userIds.some((userId) => userId.value === row.userId) &&
            row.type === query.type &&
            row.notificationDate != null &&
            row.notificationDate.equals(notificationDate) &&
            (query.friendId == null || row.friendId === query.friendId.value),
        )
        .map((row) => row.userId),
    );
  }

  async listUserIdsNotifiedWithCopy(
    query: ListUserIdsNotifiedWithCopyQuery,
  ): Promise<ReadonlySet<string>> {
    return new Set(
      [...this.#rows.values()]
        .filter(
          ({ userId, type, notificationDate, copyKey }) =>
            query.userIds.some(({ value }) => value === userId) &&
            query.types.includes(type) &&
            notificationDate != null &&
            Temporal.PlainDate.compare(query.since, notificationDate) <= 0 &&
            query.copyKeyPrefixes.some((prefix) => copyKey?.startsWith(prefix) === true),
        )
        .map(({ userId }) => userId),
    );
  }

  async listWinbackStagesSince(
    query: ListWinbackStagesSinceQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    const stagesByUserId = new Map<string, Set<string>>();
    for (const { userId, since } of query.recipients) {
      const stages = [...this.#rows.values()]
        .filter(
          (row) =>
            row.userId === userId.value &&
            row.type === "WINBACK" &&
            Temporal.Instant.compare(row.createdAt, since) >= 0,
        )
        .map((row) => metadataField(row, "stage"))
        .filter((stage) => typeof stage === "string");
      if (stages.length > 0) {
        stagesByUserId.set(userId.value, new Set(stages));
      }
    }
    return stagesByUserId;
  }

  async listNudgeSuggestedFriends(
    query: ListNudgeSuggestedFriendsQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    const friendsByUserId = new Map<string, Set<string>>();
    for (const row of this.#rows.values()) {
      const inWeek =
        row.notificationDate != null &&
        Temporal.PlainDate.compare(query.start, row.notificationDate) <= 0 &&
        Temporal.PlainDate.compare(row.notificationDate, query.end) < 0;
      if (
        row.type !== "NUDGE_SUGGEST" ||
        row.friendId == null ||
        !inWeek ||
        !query.userIds.some((userId) => userId.value === row.userId)
      ) {
        continue;
      }
      const friends = friendsByUserId.get(row.userId) ?? new Set<string>();
      friends.add(row.friendId);
      friendsByUserId.set(row.userId, friends);
    }
    return friendsByUserId;
  }

  async hasMilestoneNotification(
    userId: UserId,
    milestone: NotificationMilestone,
  ): Promise<boolean> {
    return [...this.#rows.values()].some(
      (row) =>
        row.userId === userId.value &&
        isMilestoneNotification(row) &&
        metadataField(row, "milestone") === milestone,
    );
  }

  // 유니크 인덱스에 걸리면 저장하지 않고 null을 준다
  #insert(data: CreateNotificationData): InboxNotificationReadModel | null {
    const row: InboxNotificationReadModel = {
      id: this.#sequence + 1,
      userId: data.userId,
      type: data.type,
      title: data.title,
      body: data.body,
      copyKey: data.copyKey ?? null,
      copyFacts: data.copyFacts ?? null,
      isRead: false,
      todoId: data.todoId ?? null,
      friendId: data.friendId ?? null,
      nudgeId: data.nudgeId ?? null,
      cheerId: data.cheerId ?? null,
      notificationDate: data.notificationDate ?? null,
      metadata: data.metadata ?? null,
      createdAt: instantFromDate(this.#now()),
      readAt: null,
      actionType: data.action?.type ?? "DEEP_LINK",
      actionUrl: data.action?.url ?? null,
      campaignKey: data.campaignKey ?? null,
      variantId: data.variantId ?? null,
      purpose: data.purpose ?? "TRANSACTIONAL",
      openedAt: null,
    };
    const occurrenceKey = reminderOccurrenceKeyOf(row, data.reminderOccurrenceKey);
    if (occurrenceKey != null) {
      if (this.#reminderOccurrenceKeys.has(occurrenceKey)) {
        return null;
      }
      this.#reminderOccurrenceKeys.add(occurrenceKey);
    }
    this.#sequence = row.id;
    this.#rows.set(row.id, row);
    return row;
  }
}
