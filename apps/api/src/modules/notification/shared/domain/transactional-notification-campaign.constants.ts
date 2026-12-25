/**
 * 사용자 행동으로 한 번만 발생하는 알림의 카피 버전.
 *
 * 큐 payload와 중복 방지 키는 운영 계약이므로 그대로 두고, 카피 성과만 이 키로 분리한다.
 * 카피 풀 또는 의미가 바뀌면 해당 항목만 버전을 올린다.
 */
export const TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY = {
  FOLLOW_REQUEST: "follow_request_v3",
  FOLLOW_ACCEPTED: "follow_accepted_v4",
  NUDGE_RECEIVED: "nudge_received_v3",
  NUDGE_REPLIED: "nudge_replied_v3",
  NUDGE_THANKED: "nudge_thanked_v3",
  CHEER_RECEIVED: "cheer_received_v3",
  FRIEND_COMPLETED: "friend_completed_v3",
  TODO_COMMENT_ACTIVITY: "todo_comment_activity_v3",
  INVITE_JOINED: "invite_joined_v3",
  INVITE_REWARDED: "invite_rewarded_v2",
  INVITE_PROGRESS: "invite_progress_v3",
  INVITE_QUALIFY_REMINDER: "invite_qualify_reminder_v3",
  VOICE_NOTE_DIGEST_READY: "voice_note_digest_ready_v1",
} as const;
