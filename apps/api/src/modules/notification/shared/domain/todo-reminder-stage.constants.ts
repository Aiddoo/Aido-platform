import { TODO_REMINDER_LIMITS } from "@aido/api/vocabulary";

export const SNOOZED_TODO_REMINDER_STAGE = "snooze";
export const TODO_SERIES_PAUSED_STAGE = "series-paused";

/** 다시 알림이 울릴 때 할 일 시작까지 남은 때. 문구를 고른다 */
export type SnoozedReminderTiming =
  | { readonly kind: "minutes-left"; readonly stage: string }
  | { readonly kind: "soon" }
  // 시각이 없거나 지났거나, 남은 때를 분으로 말하기에 너무 멀다
  | { readonly kind: "unspecified" };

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
