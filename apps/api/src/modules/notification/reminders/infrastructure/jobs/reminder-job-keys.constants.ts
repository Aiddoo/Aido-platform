import { createHash } from "node:crypto";

import type {
  SocialDigestEnqueueRequest,
  TimezoneReminderRetry,
} from "../../application/ports/timezone-reminder-enqueuer.port.js";

// 시간대 조회 순서는 일정하지 않고 pg-boss의 singleton_key 인덱스에는 길이 제한이 있다.
export function timezoneReminderRetryJobKey({ minute, timezones }: TimezoneReminderRetry): string {
  const group = JSON.stringify([minute.epochMilliseconds, timezones.toSorted()]);
  return `timezone-retry-${createHash("sha256").update(group).digest("hex")}`;
}

export function socialDigestJobKey({
  notificationDate,
  timezone,
  recipientUserIds,
}: SocialDigestEnqueueRequest): string {
  const recipients = recipientUserIds.map((userId) => userId.value).toSorted();
  const group = JSON.stringify([notificationDate.toString(), timezone, recipients]);
  return `social-digest-${createHash("sha256").update(group).digest("hex")}`;
}

/** 이전 배포가 예약한 작업을 같은 key로 취소해야 하므로 형식을 바꾸지 않는다. */
export function todoReminderJobKey(todoId: number, stageLabel: string): string {
  return `reminder_${todoId}_${stageLabel}`;
}

/** 휴면 기간 하나에 안내 하나. dormantSince는 그 기간의 마지막 활동일이다. */
export function todoSeriesPausedJobKey(userId: string, dormantSince: string): string {
  return `series-paused_${userId}_${dormantSince}`;
}

/** 누른 알림 하나에 다시 알림 하나. 같은 알림을 두 번 눌러도 작업은 하나다. */
export function todoReminderSnoozeJobKey(todoId: number, notificationId: number): string {
  return `reminder-snooze_${todoId}_${notificationId}`;
}
