import { DEFAULT_TODO_REMINDER_MINUTES, TODO_REMINDER_LIMITS } from '@aido/api/vocabulary';
import { DAY_MS, MINUTE_MS, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { fromEpochMs } from '@src/shared/date/instant';
import { timeOfDayToHHmm, type TimeOfDay } from '@src/shared/date/time-of-day';
import { getZoneOffsetMs, toHHmm } from '@src/shared/date/zoned';
import { clamp, uniq } from 'es-toolkit';

/** 고르는 알림을 넣을 수 없는 까닭 */
export type ReminderIssue = 'duplicate' | 'no-time' | 'out-of-range';

// 고른 시각은 시작한 날이거나 그 전날이다. 시계가 바뀌는 날은 시차가 둘이고, 겹치는 시각은 시작에 더 가까운 쪽이 앞선다
function getPickedInstantCandidates(
  startsAtMs: number,
  picked: TimeOfDay,
  timezone: string,
): number[] {
  const startOffsetMs = getZoneOffsetMs(startsAtMs, timezone);
  const earliestOffsetMs = getZoneOffsetMs(
    startsAtMs - TODO_REMINDER_LIMITS.MAX_MINUTES * MINUTE_MS,
    timezone,
  );
  const startDayMs = Math.floor((startsAtMs + startOffsetMs) / DAY_MS) * DAY_MS;
  const pickedMs = startDayMs + (picked.hour * MINUTES_PER_HOUR + picked.minute) * MINUTE_MS;

  return uniq([startOffsetMs, earliestOffsetMs]).flatMap((offsetMs) => [
    pickedMs - offsetMs,
    pickedMs - DAY_MS - offsetMs,
  ]);
}

/** 고른 시각이 시작보다 몇 분 앞인지. 시계가 바뀌는 날에도 실제로 지나는 분이다. 알림 범위 밖이거나 그날 없는 시각이면 null */
export function findReminderMinutes(
  startsAtMs: number,
  picked: TimeOfDay,
  timezone: string,
): number | null {
  const { MIN_MINUTES, MAX_MINUTES } = TODO_REMINDER_LIMITS;
  const wallTime = timeOfDayToHHmm(picked);
  const getMinutesBefore = (instantMs: number) => (startsAtMs - instantMs) / MINUTE_MS;

  const reminderMs = getPickedInstantCandidates(startsAtMs, picked, timezone).find((instantMs) => {
    const minutes = getMinutesBefore(instantMs);
    return (
      MIN_MINUTES <= minutes &&
      minutes <= MAX_MINUTES &&
      toHHmm(fromEpochMs(instantMs), timezone) === wallTime
    );
  });

  return reminderMs == null ? null : getMinutesBefore(reminderMs);
}

export function getMaxReminderMinutes({
  startsAtMs,
  nowMs,
  isRecurring,
}: {
  startsAtMs: number;
  nowMs: number;
  isRecurring: boolean;
}): number {
  // 반복의 첫 회차에 이미 지난 알림도 이후 회차에는 유효하다
  if (isRecurring) {
    return TODO_REMINDER_LIMITS.MAX_MINUTES;
  }
  // 지금 울릴 차례도 지난 알림이라(isPastReminder) 남은 시간보다 짧은 가장 큰 분이다
  const longestUpcomingMinutes = Math.ceil((startsAtMs - nowMs) / MINUTE_MS) - 1;
  return clamp(longestUpcomingMinutes, 0, TODO_REMINDER_LIMITS.MAX_MINUTES);
}

/** 고르는 칸의 알림을 넣을 수 없는 까닭. 알림 범위 밖의 시각을 골랐으면 `minutes`가 null이다 */
export function findReminderIssue(
  minutes: number | null,
  { others, maxMinutes }: { others: readonly number[]; maxMinutes: number },
): ReminderIssue | null {
  if (maxMinutes < TODO_REMINDER_LIMITS.MIN_MINUTES) {
    return 'no-time';
  }
  if (minutes == null || minutes < TODO_REMINDER_LIMITS.MIN_MINUTES || maxMinutes < minutes) {
    return 'out-of-range';
  }
  return others.includes(minutes) ? 'duplicate' : null;
}

/** 다른 시각으로 바꿀 수 있는 알림인지. 이미 지난 알림은 남은 시간에 빈 분이 있어야 바꾼다 */
export function canEditReminder(
  minutes: number,
  { selected, maxMinutes }: { selected: readonly number[]; maxMinutes: number },
): boolean {
  if (maxMinutes < TODO_REMINDER_LIMITS.MIN_MINUTES) {
    return false;
  }
  return (
    minutes <= maxMinutes || selected.filter((other) => other <= maxMinutes).length < maxMinutes
  );
}

export function findAvailableReminderMinutes(
  selected: readonly number[],
  maxMinutes: number,
): number | null {
  if (selected.length >= TODO_REMINDER_LIMITS.MAX_COUNT) {
    return null;
  }
  const preferred = DEFAULT_TODO_REMINDER_MINUTES.find(
    (minutes) => minutes <= maxMinutes && !selected.includes(minutes),
  );
  if (preferred != null) {
    return preferred;
  }
  for (let minutes = maxMinutes; minutes >= TODO_REMINDER_LIMITS.MIN_MINUTES; minutes--) {
    if (!selected.includes(minutes)) {
      return minutes;
    }
  }
  return null;
}

/** 켠 알림은 끄고 끈 알림은 켠다. 개수를 넘으면 가장 먼저 고른 알림이 빠진다 */
export function toggleReminderMinutes(selected: readonly number[], minutes: number): number[] {
  return selected.includes(minutes)
    ? selected.filter((other) => other !== minutes)
    : [...selected, minutes].slice(-TODO_REMINDER_LIMITS.MAX_COUNT);
}

/** 먼저 울리는 알림이 앞이다 */
export function sortReminderMinutes(minutes: readonly number[]): number[] {
  // Hermes에 toSorted가 없다
  return [...minutes].sort((a, b) => b - a);
}

/** 실제로 울릴 알림. 고르지 않았으면 기본 알림이다 */
export function getEffectiveReminderMinutes(
  reminderMinutes: readonly number[] | null | undefined,
): readonly number[] {
  return reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES;
}

/** 알림을 껐는지. null·생략은 기본 알림이라 끈 것이 아니다 */
export function isReminderTurnedOff(
  reminderMinutes: readonly number[] | null | undefined,
): boolean {
  return reminderMinutes?.length === 0;
}

/** 울릴 알림이 있는 할 일인지. 종일이면 시각이 남아 있어도 울리지 않는다 */
export function hasTimedReminder({
  isAllDay,
  scheduledTime,
  reminderMinutes,
}: {
  isAllDay: boolean;
  scheduledTime: string | null;
  reminderMinutes?: readonly number[] | null;
}): boolean {
  return !isAllDay && scheduledTime != null && !isReminderTurnedOff(reminderMinutes);
}

export function getReminderAtMs(startsAtMs: number, minutes: number): number {
  return startsAtMs - minutes * MINUTE_MS;
}

/** 알림이 울릴 시각이 이미 지났는지. 지금 울릴 차례도 지난 것으로 본다 */
export function isPastReminder({
  startsAtMs,
  minutes,
  nowMs,
}: {
  startsAtMs: number;
  minutes: number;
  nowMs: number;
}): boolean {
  return getReminderAtMs(startsAtMs, minutes) <= nowMs;
}
