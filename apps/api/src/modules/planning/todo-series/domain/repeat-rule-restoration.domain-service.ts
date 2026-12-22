import {
  DAYS_OF_WEEK,
  type DayOfWeek,
  type TodoRepeatFrequency,
  type TodoRepeatInterval,
} from "@aido/api/vocabulary";

import { RepeatRule, type RepeatEnd } from "./repeat-rule.vo.js";

/** 저장한 반복 규칙 칸. 할 일 목록도 규칙 행을 함께 읽어 같은 모양을 쓴다 */
export interface StoredRepeatRule {
  readonly repeatFrequency: TodoRepeatFrequency;
  readonly repeatInterval: number;
  readonly repeatWeekdays: readonly string[] | null;
  readonly repeatMonthDay: number | null;
  readonly repeatUntil: Temporal.PlainDate | null;
  readonly repeatCount: number | null;
}

function toRepeatEnd(stored: StoredRepeatRule): RepeatEnd {
  if (stored.repeatUntil != null) {
    return { type: "UNTIL", date: stored.repeatUntil.toString() };
  }
  if (stored.repeatCount != null) {
    return { type: "COUNT", count: stored.repeatCount };
  }
  return { type: "NEVER" };
}

function isDayOfWeek(value: string): value is DayOfWeek {
  return DAYS_OF_WEEK.some((weekday) => weekday === value);
}

function toInterval(value: number): TodoRepeatInterval {
  return value === 2 ? 2 : 1;
}

export function restoreRepeatRule(stored: StoredRepeatRule): RepeatRule {
  return RepeatRule.reconstitute({
    frequency: stored.repeatFrequency,
    interval: toInterval(stored.repeatInterval),
    weekdays: stored.repeatWeekdays?.filter(isDayOfWeek) ?? null,
    monthDay: stored.repeatMonthDay,
    end: toRepeatEnd(stored),
  });
}
