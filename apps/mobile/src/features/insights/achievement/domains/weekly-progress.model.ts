import { calculateWeeklyBadgeRemaining } from '@aido/api/vocabulary';
import { type DateKey, dateKeySchema, diffDateKeysInDays } from '@src/shared/date/date-key';
import { sumBy } from 'es-toolkit';
import { z } from 'zod';

import type { BadgeType } from './weekly-achievement.model';

const weeklyProgressSchema = z.object({
  endDate: dateKeySchema,
  totalTodos: z.int().nonnegative(),
  completedTodos: z.int().nonnegative(),
});
/** 아직 끝나지 않은 이번 주(월~일)의 할 일 */
export type WeeklyProgress = z.infer<typeof weeklyProgressSchema>;

interface CreateWeeklyProgressInput {
  /** 그 주 일요일 */
  endDate: DateKey;
  days: readonly { totalTodos: number; completedTodos: number }[];
}

export function createWeeklyProgress({ endDate, days }: CreateWeeklyProgressInput): WeeklyProgress {
  return {
    endDate,
    totalTodos: sumBy(days, (day) => day.totalTodos),
    completedTodos: sumBy(days, (day) => day.completedTodos),
  };
}

/** 이번 주에 다음으로 닿을 배지. 할 일이 없으면 `noTodos`, 이미 모두 끝냈으면 `allDone`이다 */
type WeeklyBadgeGoal =
  | { type: 'noTodos' }
  | { type: 'allDone' }
  | {
      type: 'next';
      badgeType: Extract<BadgeType, 'almost' | 'perfect'>;
      remainingCount: number;
    };

export const WeeklyProgressPolicy = {
  /** 남은 수는 서버가 월요일에 배지를 정하는 함수로 센다. 90%를 여기서 다시 셈하면 반올림 자리에서 어긋난다 */
  getNextGoal(progress: WeeklyProgress): WeeklyBadgeGoal {
    const { almost, perfect } = calculateWeeklyBadgeRemaining(progress);
    if (perfect == null) {
      return { type: 'noTodos' };
    }
    if (perfect === 0) {
      return { type: 'allDone' };
    }
    if (almost != null && 0 < almost) {
      return { type: 'next', badgeType: 'almost', remainingCount: almost };
    }
    return { type: 'next', badgeType: 'perfect', remainingCount: perfect };
  },

  /** 다음 배지에 닿는 할 일 수. 남은 수와 진행 막대가 같은 목표를 센다 */
  getGoalTodos(progress: WeeklyProgress): number {
    const goal = WeeklyProgressPolicy.getNextGoal(progress);
    return goal.type === 'next'
      ? progress.completedTodos + goal.remainingCount
      : progress.totalTodos;
  },

  /** 일요일이면 0이다 */
  getDaysLeft(progress: WeeklyProgress, todayKey: DateKey): number {
    return diffDateKeysInDays(todayKey, progress.endDate);
  },
};
