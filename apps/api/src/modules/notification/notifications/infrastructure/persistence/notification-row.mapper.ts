import { isPlainObject } from "es-toolkit";

import type { notification as notificationTable } from "#api/platform/database/schema/notification.schema";

import type { InboxNotificationItemReadModel } from "../../application/read-models/inbox-notification.read-model.js";
import { Notification } from "../../domain/notification.aggregate.js";

type NotificationRow = typeof notificationTable.$inferSelect;

interface InboxNotificationItemRow {
  readonly notification: NotificationRow;
  readonly senderId: string | null;
  readonly senderName: string | null;
  readonly senderProfileImage: string | null;
  readonly senderUserTag: string | null;
}

export function toNotification(row: NotificationRow): Notification {
  return Notification.reconstitute({
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    body: row.body,
    copyKey: row.copyKey,
    copyFacts: toCopyFacts(row.copyFacts),
    isRead: row.isRead,
    readAt: row.readAt,
    openedAt: row.openedAt,
    createdAt: row.createdAt,
  });
}

export function toInboxNotificationItem(
  row: InboxNotificationItemRow,
): InboxNotificationItemReadModel {
  const { notification, senderId, senderName, senderProfileImage, senderUserTag } = row;
  if (senderId == null || senderUserTag == null) {
    return { ...notification, sender: null };
  }
  return {
    ...notification,
    sender: {
      id: senderId,
      name: senderName,
      profileImage: senderProfileImage,
      userTag: senderUserTag,
    },
  };
}

function toCopyFacts(value: unknown): Readonly<Record<string, unknown>> | null {
  return isPlainObject(value) ? value : null;
}
