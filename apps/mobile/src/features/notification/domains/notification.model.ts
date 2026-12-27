import { entityIdSchema, notificationTypeSchema } from '@aido/api/common';
import {
  NOTIFICATION_ACTION_TYPE,
  NOTIFICATION_CATEGORY,
  WEATHER_RESCHEDULE_REASONS,
} from '@aido/api/vocabulary';
import { dateKeySchema } from '@src/shared/date/date-key';
import { instantSchema } from '@src/shared/date/instant';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { z } from 'zod';

export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const notificationCategorySchema = z.enum(NOTIFICATION_CATEGORY);

/** 할 일이 대상인 곳. 주인·날짜를 알면 펼친 화면이 목록 pane을 그 사람의 그 날짜 피드로 연다 */
const todoTargetShape = {
  todoId: z.int().positive(),
  ownerId: z.string().nullable(),
  dateKey: dateKeySchema.nullable(),
};

/** 알림을 누르면 열 곳. 서버 navigation 종류와 1:1이고 칸은 앱이 쓰는 것만 둔다 */
export const notificationTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('NONE') }),
  z.object({
    kind: z.literal('EXTERNAL_URL'),
    url: z.url({ protocol: /^https?$/ }),
    opensIn: z.enum([NOTIFICATION_ACTION_TYPE.BROWSER, NOTIFICATION_ACTION_TYPE.WEBVIEW]),
  }),
  z.object({ kind: z.literal('FEED') }),
  z.object({ kind: z.literal('FRIEND_FEED'), friendId: z.string() }),
  z.object({ kind: z.literal('FRIENDS') }),
  z.object({ kind: z.literal('FRIEND_REQUESTS') }),
  z.object({ kind: z.literal('TODO'), ...todoTargetShape }),
  z.object({ kind: z.literal('TODO_COMMENT'), ...todoTargetShape, commentId: entityIdSchema }),
  z.object({ kind: z.literal('NUDGE'), nudgeId: z.int().positive() }),
  z.object({ kind: z.literal('CHEER'), friendId: z.string() }),
  z.object({ kind: z.literal('WEATHER') }),
  z.object({
    kind: z.literal('WEATHER_RESCHEDULE'),
    todoIds: z.array(z.int().positive()).min(1),
    reason: z.enum(WEATHER_RESCHEDULE_REASONS),
  }),
  z.object({ kind: z.literal('ACHIEVEMENTS') }),
  z.object({ kind: z.literal('REPORTS') }),
  z.object({ kind: z.literal('SUGGESTIONS') }),
  z.object({ kind: z.literal('INVITE') }),
  z.object({ kind: z.literal('SUBSCRIPTION') }),
  z.object({ kind: z.literal('NOTIFICATIONS') }),
  z.object({ kind: z.literal('NOTIFICATION_SETTINGS') }),
  z.object({ kind: z.literal('VOICE_NOTE'), noteId: z.string() }),
]);
export type NotificationTarget = z.infer<typeof notificationTargetSchema>;

export const notificationSchema = z.object({
  id: z.int().positive(),
  type: notificationTypeSchema,
  title: z.string(),
  body: z.string(),
  isRead: z.boolean(),
  target: notificationTargetSchema,
  /** 이 알림을 만든 친구. 친구가 한 일이 아니거나 탈퇴해 찾을 수 없으면 null이다 */
  sender: z.object({ profileImage: z.string().nullable() }).nullable(),
  /** 신고할 수 있는 받은 응원. 응원 알림이 아니거나 응원 ID가 없으면 null이다 */
  receivedCheer: z
    .object({
      cheerId: z.int().positive(),
      senderId: z.string(),
      senderName: z.string().nullable(),
    })
    .nullable(),
  createdAt: instantSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

const notificationPageSchema = cursorPageSchema(notificationSchema, z.number());
export type NotificationPage = z.infer<typeof notificationPageSchema>;

/** 읽음 응답으로 본 소유. 네트워크·5xx·예산 초과는 모르는 것이라 막지 않는다 */
export type NotificationOwnership = 'ok' | 'foreign' | 'unknown';

/** 앱이 켜진 동안 받으면 다시 받을 다른 기능의 데이터. 없으면 null */
export type NotificationReceiptRefresh = 'nudge-interactions' | 'friends' | 'invite' | 'me' | null;

interface NotificationTypeRule {
  /** 친구가 한 일로 오는 알림. 그 친구가 탈퇴해 찾을 수 없어도 친구가 보낸 것이다 */
  isFromFriend: boolean;
  /** 이 알림을 만든 프리미엄 AI 기능. 열기 전에 그 기능을 쓸 수 있는지 묻는다. 아니면 null */
  aiFeature: 'AI_REPORT' | 'AI_SUGGESTION' | null;
  refreshOnReceipt: NotificationReceiptRefresh;
}

/** 알림 종류마다의 업무 규칙. 서버가 종류를 더하면 여기서 한 줄을 정해야 빌드가 된다(라벨은 view-model) */
const NOTIFICATION_TYPE_RULES = {
  FOLLOW_NEW: { isFromFriend: true, aiFeature: null, refreshOnReceipt: 'friends' },
  FOLLOW_ACCEPTED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: 'friends' },
  INVITE_JOINED: { isFromFriend: false, aiFeature: null, refreshOnReceipt: 'invite' },
  INVITE_REWARDED: { isFromFriend: false, aiFeature: null, refreshOnReceipt: 'invite' },
  INVITE_PROGRESS: { isFromFriend: false, aiFeature: null, refreshOnReceipt: 'invite' },
  INVITE_QUALIFY_REMINDER: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  NUDGE_RECEIVED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: 'nudge-interactions' },
  NUDGE_REPLIED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: 'nudge-interactions' },
  NUDGE_THANKED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: 'nudge-interactions' },
  CHEER_RECEIVED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: null },
  DAILY_COMPLETE: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  FRIEND_COMPLETED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: null },
  WEEKLY_ACHIEVEMENT: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  TODO_REMINDER: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  TODO_SHARED: { isFromFriend: true, aiFeature: null, refreshOnReceipt: null },
  WINBACK: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  WEATHER_MORNING: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  WEATHER_EVENING: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  MORNING_REMINDER: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  EVENING_REMINDER: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  LUNCH_NUDGE: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  STREAK_AT_RISK: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  WEEKLY_REPORT: { isFromFriend: false, aiFeature: 'AI_REPORT', refreshOnReceipt: null },
  MONTHLY_REPORT: { isFromFriend: false, aiFeature: 'AI_REPORT', refreshOnReceipt: null },
  AI_SUGGESTION: { isFromFriend: false, aiFeature: 'AI_SUGGESTION', refreshOnReceipt: null },
  SYSTEM_NOTICE: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  ADMIN_BROADCAST: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  ADMIN_TARGETED: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  // 보상 기간이 곧 끝난다는 알림이면 구독 화면의 남은 기간을 서버 값으로 맞춘다
  PREMIUM_GRANT_ENDING: { isFromFriend: false, aiFeature: null, refreshOnReceipt: 'me' },
  SOCIAL_DIGEST: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  NUDGE_SUGGEST: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
  // 녹음과 정리 결과가 이 기기에 있어 열기 전에 기능을 쓸 수 있는지 묻지 않는다
  VOICE_NOTE_DIGEST_READY: { isFromFriend: false, aiFeature: null, refreshOnReceipt: null },
} as const satisfies Record<NotificationType, NotificationTypeRule>;

/** 받은 푸시 종류가 바꾸는 다른 기능의 데이터. 받을 때 다시 받으면 보고 있는 화면에 새 내용이 바로 보인다 */
export function getNotificationReceiptRefresh(type: NotificationType): NotificationReceiptRefresh {
  return NOTIFICATION_TYPE_RULES[type].refreshOnReceipt;
}

/** 받은 알림(알림함 항목) */
export const NotificationPolicy = {
  /** 이 알림을 만든 프리미엄 AI 기능. 열기 전에 그 기능을 쓸 수 있는지 묻는다 */
  findAiFeature(notification: Notification): NotificationTypeRule['aiFeature'] {
    return NOTIFICATION_TYPE_RULES[notification.type].aiFeature;
  },

  /** 친구가 한 일로 온 알림인가 */
  isFromFriend(notification: Notification): boolean {
    return notification.sender != null || NOTIFICATION_TYPE_RULES[notification.type].isFromFriend;
  },

  isUnread(notification: Notification): boolean {
    return !notification.isRead;
  },
};
