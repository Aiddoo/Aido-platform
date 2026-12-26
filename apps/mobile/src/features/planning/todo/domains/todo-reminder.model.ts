import { DEFAULT_TODO_REMINDER_MINUTES, TODO_REMINDER_LIMITS } from '@aido/api/vocabulary';
import { DAY_MS, MINUTE_MS, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { fromEpochMs } from '@src/shared/date/instant';
import { timeOfDayToHHmm, type TimeOfDay } from '@src/shared/date/time-of-day';
import { getZoneOffsetMs, toHHmm } from '@src/shared/date/zoned';
import { clamp, uniq } from 'es-toolkit';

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

/** 알림을 껐는지. null·생략은 기본 알림이라 끈 것이 아니다 */
export function isReminderTurnedOff(
  reminderMinutes: readonly number[] | null | undefined,
): boolean {
  return reminderMinutes?.length === 0;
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
  return startsAtMs - minutes * MINUTE_MS <= nowMs;
}
