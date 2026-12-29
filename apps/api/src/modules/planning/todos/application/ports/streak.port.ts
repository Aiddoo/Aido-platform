import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 완료 토글과 같은 트랜잭션에서 센 사용자 현지 날짜의 할 일 현황 */
export interface TodayCompletionStats {
  readonly date: Temporal.PlainDate;
  readonly total: number;
  readonly completed: number;
}

export interface TodoToggle {
  readonly userId: UserId;
  readonly completed: boolean;
  readonly timezone: string;
  readonly todayStats: TodayCompletionStats | null;
}

export abstract class StreakPort {
  /** 오늘 현황이 없거나 현지 날짜가 바뀌었으면 다시 센다. */
  abstract recordTodoToggle(toggle: TodoToggle): Promise<void>;

  /** 기록이 없으면 연속 일수는 0, 마지막 완료일은 null이다. 실제 연속 일수는 호출자가 오늘 현황과 함께 계산한다. */
  abstract getStreakContext(userId: UserId): Promise<{
    currentStreak: number;
    lastCompletedDate: Temporal.PlainDate | null;
  }>;
}
