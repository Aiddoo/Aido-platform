import { isAllCompleted } from "@aido/api/vocabulary";

export interface StreakProgress {
  readonly currentStreak: number;
  readonly lastCompletedDate: Temporal.PlainDate | null;
}

export interface EffectiveStreakResult {
  streak: number;
  isAtRisk: boolean;
}

// 서쪽으로 이동해 요청 시간대의 오늘이 마지막 완료일보다 앞서면 이미 센 날로 본다. 완료일을 뒤로 돌리지 않는다
export function isStreakCountedThrough(
  lastCompletedDate: Temporal.PlainDate | null,
  today: Temporal.PlainDate,
): boolean {
  return lastCompletedDate != null && Temporal.PlainDate.compare(lastCompletedDate, today) >= 0;
}

/** 오늘 할 일을 모두 끝냈을 때의 연속 완료 수. 어제에 이으면 하나 늘고 끊겼으면 1이다 */
export function streakAfterAllCompleted(progress: StreakProgress, today: Temporal.PlainDate) {
  if (isStreakCountedThrough(progress.lastCompletedDate, today)) {
    return progress.currentStreak;
  }
  return isCompletedYesterday(progress, today) ? progress.currentStreak + 1 : 1;
}

/** 아직 저장하지 않은 오늘 완료까지 셈한 연속 완료와, 오늘 덜 끝내 끊길 위기인지. 저장된 수는 다시 다 끝낸 날에야 바뀌므로 어제를 놓쳤으면 0으로 읽는다 */
export function computeEffectiveStreak(
  params: StreakProgress & {
    readonly todosCompleted: number;
    readonly todosTotal: number;
    readonly today: Temporal.PlainDate;
  },
): EffectiveStreakResult {
  const { currentStreak, todosCompleted, todosTotal, today } = params;
  if (isAllCompleted(todosCompleted, todosTotal)) {
    return { streak: streakAfterAllCompleted(params, today), isAtRisk: false };
  }
  const isAlive =
    isStreakCountedThrough(params.lastCompletedDate, today) || isCompletedYesterday(params, today);
  if (!isAlive) {
    return { streak: 0, isAtRisk: false };
  }
  return {
    streak: currentStreak,
    isAtRisk:
      todosCompleted < todosTotal && currentStreak >= 2 && isCompletedYesterday(params, today),
  };
}

function isCompletedYesterday(progress: StreakProgress, today: Temporal.PlainDate): boolean {
  return progress.lastCompletedDate?.equals(today.subtract({ days: 1 })) ?? false;
}
