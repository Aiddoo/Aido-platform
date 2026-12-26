import type { NotificationType } from "../../shared/domain/notification-type.constants.js";

// 친구가 한 일로 온 알림이다. NUDGE_SUGGEST는 friendId가 있어도 서버가 권하는 알림이라 보낸 친구가 없다
export const FRIEND_SENT_NOTIFICATION_TYPES = [
  "FOLLOW_NEW",
  "FOLLOW_ACCEPTED",
  "NUDGE_RECEIVED",
  "NUDGE_REPLIED",
  "NUDGE_THANKED",
  "CHEER_RECEIVED",
  "FRIEND_COMPLETED",
  "TODO_SHARED",
] as const satisfies readonly NotificationType[];
