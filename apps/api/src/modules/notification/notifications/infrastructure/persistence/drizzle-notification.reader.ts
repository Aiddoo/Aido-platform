import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, count, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";

import { userDisplayProfiles } from "#api/modules/identity/users/identity-users-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { tupleLessThan } from "#api/platform/database/keyset";
import { notification } from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NotificationMilestone } from "../../../shared/domain/notification-milestone.constants.js";
import type { NotificationType } from "../../../shared/domain/notification-type.constants.js";
import type {
  ExistsRecentNotificationQuery,
  ListAlreadyNotifiedUserIdsQuery,
  ListNudgeSuggestedFriendsQuery,
  ListUserIdsNotifiedWithCopyQuery,
  ListWinbackStagesSinceQuery,
  NotificationHistoryReaderPort,
} from "../../application/ports/notification-history.reader.port.js";
import type {
  ListInboxNotificationsQuery,
  NotificationInboxReaderPort,
} from "../../application/ports/notification-inbox.reader.port.js";
import type { UnreadNotificationCountReaderPort } from "../../application/ports/unread-notification-count.reader.port.js";
import type {
  InboxNotificationItemReadModel,
  InboxNotificationReadModel,
} from "../../application/read-models/inbox-notification.read-model.js";
import type { NotificationId } from "../../domain/notification-id.vo.js";
import { FRIEND_SENT_NOTIFICATION_TYPES } from "../../domain/notification-sender.constants.js";
import { milestoneNotificationCondition } from "./milestone-notification.query-fragment.js";
import { toInboxNotificationItem } from "./notification-row.mapper.js";

const sender = userDisplayProfiles("sender");

@Injectable()
export class DrizzleNotificationReader
  implements
    NotificationInboxReaderPort,
    NotificationHistoryReaderPort,
    UnreadNotificationCountReaderPort
{
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findInboxNotification(
    notificationId: NotificationId,
  ): Promise<InboxNotificationReadModel | null> {
    const [row] = await this.#db
      .select()
      .from(notification)
      .where(eq(notification.id, notificationId.value))
      .limit(1);
    return row ?? null;
  }

  async listByUser(query: ListInboxNotificationsQuery): Promise<InboxNotificationItemReadModel[]> {
    const { userId, afterNotificationId, limit, unreadOnly, types } = query;
    const anchor =
      afterNotificationId == null
        ? undefined
        : await this.#db.query.notification.findFirst({
            columns: { id: true, createdAt: true },
            where: { id: afterNotificationId.value, userId: userId.value },
          });
    if (afterNotificationId != null && anchor == null) {
      return [];
    }

    const rows = await this.#db
      .select({
        notification,
        senderId: sender.userId,
        senderName: sender.name,
        senderProfileImage: sender.profileImage,
        senderUserTag: sender.userTag,
      })
      .from(notification)
      .leftJoin(
        sender,
        and(
          inArray(notification.type, [...FRIEND_SENT_NOTIFICATION_TYPES]),
          // 댓글 알림은 friendId 없이 metadata에만 보낸 사람을 남긴다
          eq(
            sender.userId,
            sql`coalesce(${notification.friendId}, ${notification.metadata} ->> 'senderId')`,
          ),
        ),
      )
      .where(
        and(
          eq(notification.userId, userId.value),
          unreadOnly ? eq(notification.isRead, false) : undefined,
          types != null ? inArray(notification.type, [...types]) : undefined,
          anchor == null
            ? undefined
            : tupleLessThan(
                [notification.createdAt, notification.id],
                [anchor.createdAt, anchor.id],
              ),
        ),
      )
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(limit);
    return rows.map(toInboxNotificationItem);
  }

  countUnread(userId: UserId, types?: readonly NotificationType[]): Promise<number> {
    return this.#db.$count(
      notification,
      and(
        eq(notification.userId, userId.value),
        eq(notification.isRead, false),
        types ? inArray(notification.type, [...types]) : undefined,
      ),
    );
  }

  async countUnreadByUsers(
    userIds: readonly UserId[],
    types?: readonly NotificationType[],
  ): Promise<ReadonlyMap<string, number>> {
    if (userIds.length === 0) {
      return new Map();
    }
    const rows = await this.#db
      .select({ userId: notification.userId, unreadCount: count() })
      .from(notification)
      .where(
        and(
          inArray(
            notification.userId,
            userIds.map((userId) => userId.value),
          ),
          eq(notification.isRead, false),
          types ? inArray(notification.type, [...types]) : undefined,
        ),
      )
      .groupBy(notification.userId);
    return new Map(rows.map((row) => [row.userId, row.unreadCount]));
  }

  async existsRecentNotification(query: ExistsRecentNotificationQuery): Promise<boolean> {
    const row = await this.#db.query.notification.findFirst({
      columns: { id: true },
      where: {
        userId: query.userId.value,
        type: query.type,
        createdAt: { gte: query.since },
        ...(query.friendId != null && { friendId: query.friendId.value }),
        ...(query.todoId != null && { todoId: query.todoId.value }),
      },
    });
    return row != null;
  }

  async listAlreadyNotifiedUserIds(query: ListAlreadyNotifiedUserIdsQuery): Promise<Set<string>> {
    const rows = await this.#db
      .select({ userId: notification.userId, count: count() })
      .from(notification)
      .where(
        and(
          inArray(
            notification.userId,
            query.userIds.map((userId) => userId.value),
          ),
          eq(notification.type, query.type),
          eq(notification.notificationDate, query.notificationDate),
          query.friendId != null ? eq(notification.friendId, query.friendId.value) : undefined,
        ),
      )
      .groupBy(notification.userId);
    return new Set(rows.map((row) => row.userId));
  }

  async listUserIdsNotifiedWithCopy(
    query: ListUserIdsNotifiedWithCopyQuery,
  ): Promise<ReadonlySet<string>> {
    if (query.userIds.length === 0 || query.copyKeyPrefixes.length === 0) {
      return new Set();
    }
    const rows = await this.#db
      .selectDistinct({ userId: notification.userId })
      .from(notification)
      .where(
        and(
          inArray(
            notification.userId,
            query.userIds.map((userId) => userId.value),
          ),
          inArray(notification.type, [...query.types]),
          gte(notification.notificationDate, query.since),
          // LIKE는 키에 든 `_`를 아무 글자로 읽는다
          or(
            ...query.copyKeyPrefixes.map(
              (prefix) => sql`starts_with(${notification.copyKey}, ${prefix})`,
            ),
          ),
        ),
      );
    return new Set(rows.map((row) => row.userId));
  }

  // 가장 이른 기준 시각 뒤의 행을 (userId, type) 인덱스로 한 번에 읽고 사용자마다 자기 기준 시각으로 거른다
  async listWinbackStagesSince(
    query: ListWinbackStagesSinceQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    const sinceByUserId = new Map(
      query.recipients.map(({ userId, since }) => [userId.value, since]),
    );
    const earliest = [...sinceByUserId.values()].toSorted(Temporal.Instant.compare).at(0);
    if (earliest == null) {
      return new Map();
    }
    const rows = await this.#db
      .select({
        userId: notification.userId,
        stage: sql<string | null>`${notification.metadata} ->> 'stage'`,
        createdAt: notification.createdAt,
      })
      .from(notification)
      .where(
        and(
          inArray(notification.userId, [...sinceByUserId.keys()]),
          eq(notification.type, "WINBACK"),
          gte(notification.createdAt, earliest),
        ),
      );
    return toValuesByUserId(
      rows.flatMap(({ userId, stage, createdAt }) => {
        const since = sinceByUserId.get(userId);
        return since != null && stage != null && Temporal.Instant.compare(createdAt, since) >= 0
          ? [{ userId, value: stage }]
          : [];
      }),
    );
  }

  async listNudgeSuggestedFriends(
    query: ListNudgeSuggestedFriendsQuery,
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    if (query.userIds.length === 0) {
      return new Map();
    }
    const rows = await this.#db
      .select({ userId: notification.userId, friendId: notification.friendId })
      .from(notification)
      .where(
        and(
          inArray(
            notification.userId,
            query.userIds.map((userId) => userId.value),
          ),
          eq(notification.type, "NUDGE_SUGGEST"),
          gte(notification.notificationDate, query.start),
          lt(notification.notificationDate, query.end),
        ),
      );
    return toValuesByUserId(
      rows.flatMap(({ userId, friendId }) =>
        friendId == null ? [] : [{ userId, value: friendId }],
      ),
    );
  }

  async hasMilestoneNotification(
    userId: UserId,
    milestone: NotificationMilestone,
  ): Promise<boolean> {
    // 종류를 걸어 (userId, type) 인덱스로 좁힌다
    const [row] = await this.#db
      .select({ id: notification.id })
      .from(notification)
      .where(and(eq(notification.userId, userId.value), milestoneNotificationCondition(milestone)))
      .limit(1);
    return row != null;
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}

function toValuesByUserId(
  rows: readonly { readonly userId: string; readonly value: string }[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const valuesByUserId = new Map<string, Set<string>>();
  for (const { userId, value } of rows) {
    const values = valuesByUserId.get(userId) ?? new Set<string>();
    values.add(value);
    valuesByUserId.set(userId, values);
  }
  return valuesByUserId;
}
