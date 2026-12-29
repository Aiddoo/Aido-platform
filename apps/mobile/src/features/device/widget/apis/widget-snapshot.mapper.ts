import type { SupportedLocale, TimeFormat } from '@aido/api/vocabulary';
import type { TodoSummary } from '@src/features/planning/todo/domains/todo-summary.model';
import type { DateKey } from '@src/shared/date/date-key';

import {
  createWidgetCalendarCompletions,
  type WidgetDayCompletion,
} from '../domains/widget-snapshot-day.model';
import type { WidgetDay, WidgetStrings } from '../schemas/widget-day-payload.schema';

export interface WidgetDaySummaries {
  today: TodoSummary;
  /** 자정 이후 표시할 잠정 요약. 받지 못했으면 생략하고 자정부터 stale을 표시한다. */
  tomorrow?: TodoSummary;
}

interface WidgetDayFormat {
  strings: WidgetStrings;
  locale: SupportedLocale;
  timeFormat: TimeFormat;
}

interface WidgetDayRecords {
  /** 그날이 든 달과 주의 완료 기록 */
  completions: readonly WidgetDayCompletion[];
  yearCompleteDates: readonly DateKey[] | null;
}

export function toWidgetDay(
  summary: TodoSummary,
  { completions, yearCompleteDates }: WidgetDayRecords,
  { strings, locale, timeFormat }: WidgetDayFormat,
): WidgetDay {
  return {
    state: summary.totalTodos > 0 ? 'data' : 'empty',
    date: summary.date,
    totalTodos: summary.totalTodos,
    completedTodos: summary.completedTodos,
    currentStreak: summary.currentStreak,
    topTodos: summary.topTodos.map((todo) => ({
      id: todo.id,
      title: todo.title,
      completed: todo.completed,
      categoryColor: todo.categoryColor,
      scheduledLocalTime: todo.scheduledLocalTime,
    })),
    completions: createWidgetCalendarCompletions(summary, completions),
    yearCompleteDates: yearCompleteDates && [...yearCompleteDates],
    strings,
    locale,
    timeFormat,
  };
}

export function toLoggedOutWidgetDay(
  localDate: DateKey,
  { strings, locale, timeFormat }: WidgetDayFormat,
): WidgetDay {
  return {
    state: 'loggedOut',
    date: localDate,
    totalTodos: 0,
    completedTodos: 0,
    currentStreak: 0,
    topTodos: [],
    completions: [],
    yearCompleteDates: null,
    strings,
    locale,
    timeFormat,
  };
}
