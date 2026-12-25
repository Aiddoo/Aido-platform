import { TODO_REMINDER_LIMITS } from "@aido/api/vocabulary";

export const SNOOZED_TODO_REMINDER_STAGE = "snooze";
export const TODO_SERIES_PAUSED_STAGE = "series-paused";

/** 다시 알림 문구. 할 일 시각 전에 울리면 곧 시작, 시각이 지났거나 없으면 이제 시작을 권한다 */
export type SnoozedReminderTiming = "before-start" | "started";

export function reminderLeadMinutes(stage: unknown): number | null {
  if (typeof stage !== "string" || !/^[1-9]\d{0,2}min$/u.test(stage)) {
    return null;
  }
  const minutes = Number.parseInt(stage, 10);
  return minutes <= TODO_REMINDER_LIMITS.MAX_MINUTES ? minutes : null;
}

export function isActionableTodoReminderStage(stage: unknown): boolean {
  return stage === SNOOZED_TODO_REMINDER_STAGE || reminderLeadMinutes(stage) != null;
}

export function invalidReminderStage(): Error {
  return new Error("Invalid todo reminder stage");
}
