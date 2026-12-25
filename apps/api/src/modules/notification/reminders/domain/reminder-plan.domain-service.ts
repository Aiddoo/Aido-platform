import { DEFAULT_TODO_REMINDER_MINUTES } from "@aido/api/vocabulary";

import { MINUTE_MS } from "#api/shared/domain/time/time-units";

import { invalidReminderStage } from "../../shared/domain/todo-reminder-stage.constants.js";
import { REMINDER_LATE_SKIP_REASON } from "./notification-schedule.domain-service.js";
import { Reminder } from "./reminder.aggregate.js";

// 발송 단계와 별개로 기존 두 예약 키를 재사용해 변경 전 설정을 조회하지 않고 취소한다.
export const REMINDER_STAGES = DEFAULT_TODO_REMINDER_MINUTES.map((minutes) => ({
  leadTimeMs: minutes * MINUTE_MS,
  label: `${minutes}min`,
}));

export interface PlannedReminderJob {
  readonly label: string;
  readonly slot: string;
  readonly delay: number;
}

export function planReminderJobs(
  scheduledMs: number,
  nowMs: number,
  reminderMinutes?: readonly number[] | null,
): PlannedReminderJob[] {
  return (reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES).flatMap((minutes, index) => {
    const reminder = Reminder.create(scheduledMs, minutes);
    const delay = reminder.fireAtMs - nowMs;
    const slot = REMINDER_STAGES[index];
    return delay > 0 && slot != null
      ? [{ label: reminder.stageLabel, slot: slot.label, delay }]
      : [];
  });
}

/** 예약한 뒤에도 그 단계가 그대로 골라져 있고 할 일 시각이 같으며 울릴 시각이 되었는지 */
export function isReminderStillPlanned(params: {
  readonly reminder: Reminder;
  readonly reminderMinutes: readonly number[] | null | undefined;
  readonly scheduledAt: Temporal.Instant;
  /** 예약할 때의 할 일 시각. 이 값이 없던 때 예약한 작업은 견주지 않는다 */
  readonly plannedAtMs: number | undefined;
  readonly now: Temporal.Instant;
}): boolean {
  const { reminder, reminderMinutes, scheduledAt, plannedAtMs, now } = params;
  return (
    reminder.isSelected(reminderMinutes) &&
    (plannedAtMs == null || plannedAtMs === scheduledAt.epochMilliseconds) &&
    reminder.fireAtMs <= now.epochMilliseconds
  );
}

export function reminderFireAt(
  scheduledAt: Temporal.Instant,
  stageLabel: string,
): Temporal.Instant {
  const reminder = Reminder.reconstitute(scheduledAt.epochMilliseconds, stageLabel);
  if (reminder == null) {
    throw invalidReminderStage();
  }
  return Temporal.Instant.fromEpochMilliseconds(reminder.fireAtMs);
}

// 할 일이 시작된 뒤에는 "N분 뒤 시작" 문구가 틀리므로 늦음 한도 안이어도 보내지 않는다
const REMINDER_STARTED_SKIP_REASON = "todo-started";

export type ReminderLateSkipReason =
  | typeof REMINDER_LATE_SKIP_REASON
  | typeof REMINDER_STARTED_SKIP_REASON;

/**
 * 지금 보내면 늦는 단계의 사유. null이면 보낸다.
 * 마지막 발송 시각은 min(울려야 했던 시각 + limitMinutes, 할 일 시각)이고 할 일 시각 자체는 이미 늦은 것으로 본다.
 */
export function reminderLateSkipReason(params: {
  readonly scheduledAt: Temporal.Instant;
  readonly stageLabel: string;
  readonly now: Temporal.Instant;
  readonly limitMinutes: number;
}): ReminderLateSkipReason | null {
  if (Temporal.Instant.compare(params.now, params.scheduledAt) >= 0) {
    return REMINDER_STARTED_SKIP_REASON;
  }
  const lateLimit = reminderFireAt(params.scheduledAt, params.stageLabel).add({
    minutes: params.limitMinutes,
  });
  return Temporal.Instant.compare(params.now, lateLimit) > 0 ? REMINDER_LATE_SKIP_REASON : null;
}

/** 특정 todoId의 모든 단계 잡 라벨(취소 시 순회용) */
export function allReminderLabels(): string[] {
  return REMINDER_STAGES.map((stage) => stage.label);
}
