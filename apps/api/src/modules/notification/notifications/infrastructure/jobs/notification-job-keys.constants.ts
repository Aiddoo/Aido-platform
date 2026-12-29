import { match } from "ts-pattern";

import { instantFromDate } from "#api/shared/domain/time/instant";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { nudgeSource } from "../../domain/notification-deduplication.domain-service.js";
import {
  NotificationJobName,
  type NotificationRuntimeJob,
  type NudgeSentJobData,
} from "./notification.queue.js";

export function notificationEventJobKey(
  job: Exclude<NotificationRuntimeJob, { name: typeof NotificationJobName.PUSH_RECEIPTS }>,
  occurredAt: Date,
): string {
  return match(job)
    .with(
      { name: NotificationJobName.FOLLOW_NEW },
      ({ data }) => `follow-new-${data.followerId}-${data.followingId}`,
    )
    .with(
      { name: NotificationJobName.FOLLOW_MUTUAL },
      ({ data }) => `follow-mutual-${data.userId}-${data.friendId}`,
    )
    .with({ name: NotificationJobName.NUDGE_SENT }, ({ data }) => `nudge-${data.nudgeId}`)
    .with({ name: NotificationJobName.CHEER_SENT }, ({ data }) => `cheer-${data.cheerId}`)
    .with(
      { name: NotificationJobName.BILLING_ISSUE },
      ({ data }) =>
        `billing-issue-${data.userId}-${localDateIn(instantFromDate(occurredAt), "UTC").toString()}`,
    )
    .with(
      { name: NotificationJobName.FRIEND_COMPLETED },
      ({ data }) =>
        `friend-completed-${data.friendId}-${localDateIn(instantFromDate(occurredAt), data.timezone).toString()}`,
    )
    .with(
      { name: NotificationJobName.MILESTONE_REACHED },
      ({ data }) => `milestone-${data.userId}-${data.milestone}`,
    )
    .exhaustive();
}

function nudgeSourceJobKey(data: NudgeSentJobData): string {
  return `${nudgeSource(data.todoId)}-${data.nudgeId}-${data.receiverId}`;
}

// 기존 nudge-<id>에는 두 출처 모두 있을 수 있어 같은 사건임을 확인한 경우에만 등록을 건너뛴다.
export function nudgeJobKeyOnConflict(
  data: NudgeSentJobData,
  stored: NotificationRuntimeJob | null,
): string | null {
  const key = nudgeSourceJobKey(data);
  if (stored?.name === NotificationJobName.NUDGE_SENT && nudgeSourceJobKey(stored.data) === key) {
    return null;
  }
  return key;
}
