import { DEFAULT_TODO_REMINDER_MINUTES, TODO_REMINDER_LIMITS } from '@aido/api/vocabulary';
import { DAY_MS, MINUTE_MS, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import {
  formatHHmmTime,
  type DateFormatContext,
  type TimeFormat,
} from '@src/shared/date/format/date-format';
import { fromEpochMs } from '@src/shared/date/instant';
import { timeOfDayToHHmm, type TimeOfDay } from '@src/shared/date/time-of-day';
import { getZoneOffsetMs, toHHmm } from '@src/shared/date/zoned';

import { type Todo, TodoPolicy } from '../domains/todo.model';

export function formatTodoTime(
  todo: Todo,
  timeFormat: TimeFormat,
  context: DateFormatContext,
): string | null {
  const localTime = TodoPolicy.findLocalTime(todo, context.timezone);
  return localTime == null ? null : formatHHmmTime(localTime, timeFormat, context);
}

export function findReminderMinutes(
  startsAtMs: number,
  picked: TimeOfDay,
  timezone: string,
): number | null {
  const { MIN_MINUTES, MAX_MINUTES } = TODO_REMINDER_LIMITS;
  const wallStartMs = startsAtMs + getZoneOffsetMs(startsAtMs, timezone);
  const wallTime = timeOfDayToHHmm(picked);
  // 전날과 시계가 바뀌는 날에도 실제 경과 분으로 저장한다. 겹치는 시각은 시작에 더 가까운 쪽을 고른다.
  const offsets = new Set([
    getZoneOffsetMs(startsAtMs, timezone),
    getZoneOffsetMs(startsAtMs - MAX_MINUTES * MINUTE_MS, timezone),
  ]);
  const wallDayMs = Math.floor(wallStartMs / DAY_MS) * DAY_MS;
  const pickedMs = wallDayMs + (picked.hour * MINUTES_PER_HOUR + picked.minute) * MINUTE_MS;
  for (const offset of offsets) {
    for (const localMs of [pickedMs, pickedMs - DAY_MS]) {
      const instantMs = localMs - offset;
      const minutes = (startsAtMs - instantMs) / MINUTE_MS;
      if (
        MIN_MINUTES <= minutes &&
        minutes <= MAX_MINUTES &&
        toHHmm(fromEpochMs(instantMs), timezone) === wallTime
      ) {
        return minutes;
      }
    }
  }
  return null;
}

export function getMaxReminderMinutes(
  startsAtMs: number,
  nowMs: number,
  isRecurring: boolean,
): number {
  // 반복의 첫 회차에 이미 지난 알림도 이후 회차에는 유효하다.
  if (isRecurring) {
    return TODO_REMINDER_LIMITS.MAX_MINUTES;
  }
  const minutesUntilStart = Math.ceil((startsAtMs - nowMs) / MINUTE_MS);
  return Math.max(0, Math.min(TODO_REMINDER_LIMITS.MAX_MINUTES, minutesUntilStart - 1));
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
