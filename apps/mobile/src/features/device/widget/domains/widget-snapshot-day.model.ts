import { timeOfDaySchema } from '@aido/api/common';
import type { TodoSummary } from '@src/features/planning/todo/domains/todo-summary.model';
import {
  type DateKey,
  dateKeySchema,
  getCalendarWeek,
  isSameMonthDateKey,
  isSameYearDateKey,
} from '@src/shared/date/date-key';
import { orderBy } from 'es-toolkit';
import { z } from 'zod';

/** 할 일 하나에서 차례를 정하는 데 쓰는 칸 */
export const widgetTodoSchema = z.object({
  completed: z.boolean(),
  /** 고른 시각(HH:mm) */
  scheduledLocalTime: timeOfDaySchema.nullable(),
});

/** 달력에 표시할 할 일이 있던 날. complete는 앱 달력이 다 한 날로 보는 날이다 */
const widgetDayCompletionSchema = z.object({
  date: dateKeySchema,
  status: z.enum(['complete', 'remaining']),
});
export type WidgetDayCompletion = z.infer<typeof widgetDayCompletionSchema>;

/** 하루치 위젯 표시. 무엇을 보일지 정하는 칸만 둔다(문구와 제목은 저장 모양이 더한다) */
export const widgetSnapshotDaySchema = z.object({
  /** data: 그날 할 일 있음 · empty: 로그인했으나 그날 할 일 없음 · loggedOut: 비로그인 */
  state: z.enum(['data', 'empty', 'loggedOut']),
  /** 이 day가 설명하는 로컬 날짜 — 렌더 시점 오늘 key와 비교한다 */
  date: dateKeySchema,
  totalTodos: z.int().min(0),
  completedTodos: z.int().min(0),
  topTodos: z.array(widgetTodoSchema),
  /** 그날이 든 달과 주의 완료 기록. 할 일이 없는 날은 빠진다 */
  completions: z.array(widgetDayCompletionSchema),
  /** 그해에 다 한 날. 아직 받지 못했으면 null이다 */
  yearCompleteDates: z.array(dateKeySchema).nullable(),
});
export type WidgetSnapshotDay = z.infer<typeof widgetSnapshotDaySchema>;

export function createWidgetDayCompletion(date: DateKey, isComplete: boolean): WidgetDayCompletion {
  return { date, status: isComplete ? 'complete' : 'remaining' };
}

// 요약이 달력·한 해 조회보다 새것이라 그날의 기록은 요약으로 바꾼다
export function createWidgetCalendarCompletions(
  summary: TodoSummary,
  completions: readonly WidgetDayCompletion[],
): WidgetDayCompletion[] {
  const week = getCalendarWeek(summary.date);
  const otherDays = completions.filter(
    ({ date }) =>
      date !== summary.date &&
      (isSameMonthDateKey(date, summary.date) ||
        (week.startDateKey <= date && date <= week.endDateKey)),
  );
  if (summary.totalTodos === 0) {
    return otherDays;
  }
  const current = createWidgetDayCompletion(summary.date, summary.isComplete);
  return orderBy([...otherDays, current], [(completion) => completion.date], ['asc']);
}

export function createWidgetYearCompleteDates(
  summary: TodoSummary,
  completeDates: readonly DateKey[],
): DateKey[] {
  const otherDates = completeDates.filter(
    (date) => date !== summary.date && isSameYearDateKey(date, summary.date),
  );
  return summary.isComplete ? [...otherDates, summary.date] : otherDates;
}

export const WidgetSnapshotDayPolicy = {
  getRemainingCount(day: WidgetSnapshotDay): number {
    return Math.max(0, day.totalTodos - day.completedTodos);
  },

  isAllDone(day: WidgetSnapshotDay): boolean {
    const current = day.completions.find(({ date }) => date === day.date);
    if (current != null) {
      return current.status === 'complete';
    }
    // 그날의 요약을 완료 기록에 담지 않던 이전 스냅숏만 저장된 개수로 읽는다
    return 0 < day.totalTodos && this.getRemainingCount(day) === 0;
  },

  /** 끝내지 않은 것이 먼저이고 그 안에서 시각이 이른 순서다. 시각이 없으면 뒤이고 받은 순서를 지킨다 */
  getTodosInOrder<Day extends WidgetSnapshotDay>(day: Day): Day['topTodos'][number][] {
    const todos: readonly Day['topTodos'][number][] = day.topTodos;
    return orderBy(
      todos,
      [
        (todo) => todo.completed,
        (todo) => todo.scheduledLocalTime == null,
        (todo) => todo.scheduledLocalTime ?? '',
      ],
      ['asc', 'asc', 'asc'],
    );
  },

  /** 다 한 날. 그날이 든 주 때문에 받은 옆 달의 날도 든다 */
  getCompleteDates(day: WidgetSnapshotDay): DateKey[] {
    return day.completions
      .filter((completion) => completion.status === 'complete')
      .map((completion) => completion.date);
  },

  getCompleteDatesInMonth(day: WidgetSnapshotDay): DateKey[] {
    return this.getCompleteDates(day).filter((date) => isSameMonthDateKey(date, day.date));
  },
};
