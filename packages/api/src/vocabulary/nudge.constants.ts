export const NUDGE_LIMITS = {
  COOLDOWN_HOURS: 24,
  MAX_MESSAGE_LENGTH: 200,
} as const;

export const REMIND_NUDGE_LIMITS = {
  COOLDOWN_HOURS: 1,
  MAX_MESSAGE_LENGTH: 200,
} as const;

/**
 * 지금 콕을 보낼 수 있는지. AVAILABLE: 보낼 수 있음, SENT: 보냈고 아직 다시 보낼 수 없음,
 * UNAVAILABLE: 보낼 대상이 아님. 앱은 모르는 값을 UNAVAILABLE로 읽는다.
 */
export const NUDGE_AVAILABILITY_STATES = ["AVAILABLE", "SENT", "UNAVAILABLE"] as const;

export const NUDGE_REPLY_KINDS = ["STARTING", "THANKFUL", "LATER"] as const;

export type NudgeReplyKind = (typeof NUDGE_REPLY_KINDS)[number];

export const NUDGE_DIRECTIONS = ["received", "sent"] as const;

export type NudgeDirection = (typeof NUDGE_DIRECTIONS)[number];
