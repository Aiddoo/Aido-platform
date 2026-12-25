import type { NotificationType } from "../../shared/domain/notification-type.constants.js";

/**
 * 알림 종류마다 필요한 동의. 새 종류를 빠뜨리면 광고 동의가 없는 사람에게 나갈 수 있어 모두 적게 한다.
 * MARKETING은 스스로 한 행동의 결과가 아니라 다시 오거나 더 쓰기를 권하는 알림이다.
 */
const PUSH_CONSENT_BY_TYPE = {
  WINBACK: "MARKETING",
  SOCIAL_DIGEST: "MARKETING",
  NUDGE_SUGGEST: "MARKETING",
  LUNCH_NUDGE: "MARKETING",
  STREAK_AT_RISK: "MARKETING",
  // 초대받은 사람이 직접 한 행동의 결과가 아니라 사용 시작을 권하는 자동 알림이다
  INVITE_QUALIFY_REMINDER: "MARKETING",
  FOLLOW_NEW: "SERVICE",
  FOLLOW_ACCEPTED: "SERVICE",
  NUDGE_RECEIVED: "SERVICE",
  NUDGE_REPLIED: "SERVICE",
  NUDGE_THANKED: "SERVICE",
  CHEER_RECEIVED: "SERVICE",
  DAILY_COMPLETE: "SERVICE",
  FRIEND_COMPLETED: "SERVICE",
  TODO_REMINDER: "SERVICE",
  TODO_SHARED: "SERVICE",
  MORNING_REMINDER: "SERVICE",
  EVENING_REMINDER: "SERVICE",
  WEATHER_MORNING: "SERVICE",
  WEATHER_EVENING: "SERVICE",
  WEEKLY_ACHIEVEMENT: "SERVICE",
  WEEKLY_REPORT: "SERVICE",
  MONTHLY_REPORT: "SERVICE",
  // 구독한 AI 제안의 결과라 이용 중인 서비스 정보다
  AI_SUGGESTION: "SERVICE",
  // 다 되면 알려 달라고 맡긴 일의 결과다
  VOICE_NOTE_DIGEST_READY: "SERVICE",
  INVITE_JOINED: "SERVICE",
  INVITE_PROGRESS: "SERVICE",
  INVITE_REWARDED: "SERVICE",
  // 보상·체험 종료와 갱신 안내는 이용 중인 혜택의 거래 정보다
  PREMIUM_GRANT_ENDING: "SERVICE",
  PREMIUM_TRIAL_ENDING: "SERVICE",
  PREMIUM_RENEWAL_UPCOMING: "SERVICE",
  SYSTEM_NOTICE: "SERVICE",
  // 관리자 공지가 광고인지는 보낼 때 정한 purpose가 말한다
  ADMIN_BROADCAST: "SERVICE",
  ADMIN_TARGETED: "SERVICE",
} as const satisfies Record<NotificationType, "MARKETING" | "SERVICE">;

/**
 * 사용자가 직접 정한 시각이거나 방금 맡긴 일의 결과라 야간 수신을 꺼도 보내는 알림 타입. 광고성 야간 금지는 이 목록보다 먼저 적용된다
 *
 * - TODO_REMINDER: 사용자가 정한 할 일 시각의 60·10분 전. 그 자리에 대신 보내는 반복 멈춤 안내도 같은 시각이다
 * - MORNING_REMINDER·EVENING_REMINDER: 프리미엄이 고른 시각. 무료 기본 08:00·19:00은 야간 밖이다
 * - WEATHER_MORNING·WEATHER_EVENING: 사용자가 고른 날씨 알림 시각
 * - VOICE_NOTE_DIGEST_READY: 조금 전에 직접 맡긴 녹음 정리의 끝. 정리는 몇 분 안에 끝난다
 */
const NIGHT_EXEMPT_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  "TODO_REMINDER",
  "MORNING_REMINDER",
  "EVENING_REMINDER",
  "WEATHER_MORNING",
  "WEATHER_EVENING",
  "VOICE_NOTE_DIGEST_READY",
]);

/**
 * 일반 시간당 한도(사용자당 1시간 15회)로 막지도 세지도 않는 알림 타입. 광고성·소셜은 한도를 그대로 따른다
 *
 * - TODO_REMINDER: 사용자가 정한 할 일 시각의 60·10분 전이라 한 시간에 할 일이 몰려도(8개면 16건) 모두 보낸다. 반복 멈춤 안내도 같은 타입이다
 */
const GENERAL_RATE_LIMIT_EXEMPT_NOTIFICATION_TYPES: ReadonlySet<NotificationType> =
  new Set<NotificationType>(["TODO_REMINDER"]);

/**
 * 설정의 "AI 제안·리포트 알림"(aiPushEnabled)이 끄는 알림 타입. 무료 주간 성취(WEEKLY_ACHIEVEMENT)는 AI가 만들지 않아,
 * 녹음 정리 완료(VOICE_NOTE_DIGEST_READY)는 AI가 먼저 권한 것이 아니라 사용자가 맡긴 일이라 넣지 않는다
 */
const AI_NOTIFICATION_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  "AI_SUGGESTION",
  "WEEKLY_REPORT",
  "MONTHLY_REPORT",
]);

export function isMarketingNotification(type: NotificationType): boolean {
  return PUSH_CONSENT_BY_TYPE[type] === "MARKETING";
}

/** 자동으로 보내는 참여 유도 알림인지. 지금은 광고성 알림과 같은 목록이다 */
export function isAutomatedEngagementNotification(type: NotificationType): boolean {
  return isMarketingNotification(type);
}

export function isNightExemptNotification(type: NotificationType): boolean {
  return NIGHT_EXEMPT_NOTIFICATION_TYPES.has(type);
}

export function isGeneralRateLimitExemptNotification(type: NotificationType): boolean {
  return GENERAL_RATE_LIMIT_EXEMPT_NOTIFICATION_TYPES.has(type);
}

/** 알림함 기록은 남기고 푸시만 끈다(야간 수신 설정과 같다) */
export function isAiPushDisabled(
  type: NotificationType,
  preference: { readonly aiPushEnabled: boolean },
): boolean {
  return !preference.aiPushEnabled && AI_NOTIFICATION_TYPES.has(type);
}
