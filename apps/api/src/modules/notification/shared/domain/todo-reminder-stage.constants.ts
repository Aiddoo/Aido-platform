import { TODO_REMINDER_LIMITS } from "@aido/api/vocabulary";

export const SNOOZED_TODO_REMINDER_STAGE = "snooze";
export const TODO_SERIES_PAUSED_STAGE = "series-paused";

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
