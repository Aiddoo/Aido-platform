import { TODO_SERIES_LIMITS } from '@aido/api/vocabulary';
import {
  addDaysToDateKey,
  type DateKey,
  dateKeySchema,
  getMonthEndDateKey,
} from '@src/shared/date/date-key';
import { z } from 'zod';

import { todoRepeatSchema } from './todo-repeat.model';

export const todoSeriesSchema = z.object({
  id: z.string(),
  repeat: todoRepeatSchema,
  startDate: dateKeySchema,
});
export type TodoSeries = z.infer<typeof todoSeriesSchema>;

interface RepeatHorizonQuery {
  dateKey: DateKey;
  todayKey: DateKey;
}

// 서버가 반복 회차를 미리 만드는 범위(오늘 + VISIBLE_AHEAD_DAYS, 그 날 포함)를 넘어간 날짜인지
export function isBeyondRepeatHorizon({ dateKey, todayKey }: RepeatHorizonQuery): boolean {
  return dateKey > addDaysToDateKey(todayKey, TODO_SERIES_LIMITS.VISIBLE_AHEAD_DAYS);
}

// 그 달의 마지막 날이 범위를 넘으면 아직 만들지 않은 회차가 있을 수 있는 달이다
export function isMonthBeyondRepeatHorizon({ dateKey, todayKey }: RepeatHorizonQuery): boolean {
  return isBeyondRepeatHorizon({ dateKey: getMonthEndDateKey(dateKey), todayKey });
}
