import { EMPTY_MORNING_DAYS, RESTING_FIRST_DAY } from "./recipient-activity.constants.js";
import type { RecipientActivityStatus } from "./recipient-activity.domain-service.js";

interface TimedAgendaTodo {
  readonly title: string;
  /** 벽시계 HH:mm */
  readonly localTime: string;
}

/** 하루에 걸친 할 일 요약. 여러 날 할 일은 걸친 날마다 든다 */
export interface TodoDayAgenda {
  readonly totalCount: number;
  readonly openCount: number;
  /** 끝내지 않았고 시각이 아직 오지 않은 첫 할 일 */
  readonly nextTimed: TimedAgendaTodo | null;
  /** 끝내지 않은 첫 할 일의 제목 */
  readonly firstOpenTitle: string | null;
}

export type MorningReminderBriefing =
  | { readonly kind: "pausing" }
  | { readonly kind: "timed"; readonly count: number; readonly todo: TimedAgendaTodo }
  | { readonly kind: "untimed"; readonly count: number; readonly todoTitle: string | null }
  | {
      readonly kind: "single";
      readonly todoTitle: string;
      /** 시각이 없거나 이미 지났으면 null */
      readonly localTime: string | null;
    }
  | { readonly kind: "leftover"; readonly count: number }
  | { readonly kind: "empty" };

/** 아침 알림에 담을 내용. 보내지 않을 아침이면 null이다 */
export function decideMorningReminder(params: {
  readonly status: RecipientActivityStatus;
  readonly today: TodoDayAgenda;
  /** 어제가 마지막 날이었는데 끝내지 않은 할 일 수 */
  readonly leftoverCount: number;
}): MorningReminderBriefing | null {
  const { status, today, leftoverCount } = params;
  if (status.state === "resting") {
    return status.daysSinceLastUse === RESTING_FIRST_DAY ? { kind: "pausing" } : null;
  }
  if (today.totalCount > 0) {
    return morningAgendaBriefing(today);
  }
  // 처음인 사람은 처음 일주일 안내가, 뜸해진 사람은 쉬는 것이 우선이라 빈 날에는 쓰는 중인 사람에게만 보낸다
  if (status.state !== "active" || !EMPTY_MORNING_DAYS.includes(status.daysSinceLastUse)) {
    return null;
  }
  return leftoverCount > 0 ? { kind: "leftover", count: leftoverCount } : { kind: "empty" };
}

function morningAgendaBriefing({
  openCount,
  nextTimed,
  firstOpenTitle,
}: TodoDayAgenda): MorningReminderBriefing | null {
  if (openCount === 0) {
    return null;
  }
  const timed = readableTimedTodo(nextTimed);
  const todoTitle = readableTitle(firstOpenTitle);
  if (openCount === 1 && todoTitle != null) {
    return { kind: "single", todoTitle, localTime: timed?.localTime ?? null };
  }
  return timed == null
    ? { kind: "untimed", count: openCount, todoTitle }
    : { kind: "timed", count: openCount, todo: timed };
}

export type EveningReminderBriefing =
  | { readonly kind: "streakWeek" }
  | { readonly kind: "streakTwoWeeks" }
  | { readonly kind: "streakMonth"; readonly streak: number }
  | { readonly kind: "streak"; readonly streak: number }
  | { readonly kind: "tomorrowTimed"; readonly todo: TimedAgendaTodo }
  | { readonly kind: "tomorrowTodos"; readonly count: number }
  | { readonly kind: "tomorrowEmpty"; readonly completedCount: number }
  | { readonly kind: "streakAtRiskPartial"; readonly streak: number; readonly remaining: number }
  | { readonly kind: "streakAtRiskNone"; readonly streak: number }
  | { readonly kind: "oneLeft"; readonly todoTitle: string }
  | { readonly kind: "partial"; readonly completedCount: number; readonly remaining: number }
  | { readonly kind: "none"; readonly remaining: number };

interface EveningReminderFacts {
  readonly status: RecipientActivityStatus;
  readonly today: TodoDayAgenda;
  readonly tomorrow: TodoDayAgenda;
  /** 오늘 완료까지 셈한 연속 완료 */
  readonly streak: number;
  /** 오늘 덜 끝내 연속 기록이 끊길 위기이고, 오늘 그 알림을 아직 받지 않았다 */
  readonly isStreakAtRisk: boolean;
}

/** 저녁 알림에 담을 내용. 오늘 할 일이 없었거나 쉬는 중이면 null이다 */
export function decideEveningReminder(facts: EveningReminderFacts): EveningReminderBriefing | null {
  const { status, today } = facts;
  if (status.state === "resting" || today.totalCount === 0) {
    return null;
  }
  return today.openCount === 0 ? completedEveningBriefing(facts) : remainingEveningBriefing(facts);
}

const STREAK_WEEK_DAYS = 7;
const STREAK_TWO_WEEKS_DAYS = 14;
const STREAK_MONTH_DAYS = 30;
const STREAK_MIN_DAYS = 2;

function completedEveningBriefing({
  today,
  tomorrow,
  streak,
}: EveningReminderFacts): EveningReminderBriefing {
  if (streak >= STREAK_MONTH_DAYS && streak % STREAK_MONTH_DAYS === 0) {
    return { kind: "streakMonth", streak };
  }
  if (streak === STREAK_TWO_WEEKS_DAYS) {
    return { kind: "streakTwoWeeks" };
  }
  if (streak === STREAK_WEEK_DAYS) {
    return { kind: "streakWeek" };
  }
  const tomorrowTimed = readableTimedTodo(tomorrow.nextTimed);
  if (tomorrowTimed != null) {
    return { kind: "tomorrowTimed", todo: tomorrowTimed };
  }
  // 할 일이 빈 날은 연속 기록이 이어지지 않아 "내일이면 N일째"가 사실이 되려면 내일 할 일이 있어야 한다
  if (tomorrow.openCount === 0) {
    return { kind: "tomorrowEmpty", completedCount: today.totalCount };
  }
  return streak >= STREAK_MIN_DAYS
    ? { kind: "streak", streak }
    : { kind: "tomorrowTodos", count: tomorrow.openCount };
}

function remainingEveningBriefing({
  today,
  streak,
  isStreakAtRisk,
}: EveningReminderFacts): EveningReminderBriefing {
  const remaining = today.openCount;
  const completedCount = today.totalCount - remaining;
  if (isStreakAtRisk) {
    return completedCount > 0
      ? { kind: "streakAtRiskPartial", streak, remaining }
      : { kind: "streakAtRiskNone", streak };
  }
  const todoTitle = readableTitle(today.firstOpenTitle);
  if (remaining === 1 && todoTitle != null) {
    return { kind: "oneLeft", todoTitle };
  }
  return completedCount > 0
    ? { kind: "partial", completedCount, remaining }
    : { kind: "none", remaining };
}

// 공백뿐인 제목은 저장될 수 있다. 빈 따옴표를 보이지 않게 제목이 없는 것으로 본다
function readableTitle(title: string | null): string | null {
  const trimmed = title?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function readableTimedTodo(todo: TimedAgendaTodo | null): TimedAgendaTodo | null {
  const title = readableTitle(todo?.title ?? null);
  return todo == null || title == null ? null : { title, localTime: todo.localTime };
}
