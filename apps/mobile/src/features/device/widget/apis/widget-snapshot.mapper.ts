import type { SupportedLocale, TimeFormat } from '@aido/api/vocabulary';
import type { DateKey } from '@src/shared/date/date-key';

import type { WidgetDayCompletion } from '../domains/widget-snapshot.model';
import type { WidgetDay, WidgetStrings } from '../schemas/widget-day-payload.schema';

/** todo feature에 의존하지 않도록 GET v1/todos/summary 모델과 같은 모양을 구조적 타입으로 둔다 */
export interface WidgetSummaryInput {
  date: DateKey;
  totalTodos: number;
  completedTodos: number;
  isComplete: boolean;
  currentStreak: number;
  topTodos: readonly {
    id: number;
    title: string;
    completed: boolean;
    categoryColor: string;
    scheduledLocalTime: string | null;
  }[];
}

export interface WidgetDaySummaries {
  today: WidgetSummaryInput;
  /** 자정 이후 표시할 잠정 요약. 받지 못했으면 생략하고 자정부터 stale을 표시한다. */
  tomorrow?: WidgetSummaryInput;
}

interface WidgetDayFormat {
  strings: WidgetStrings;
  locale: SupportedLocale;
  timeFormat: TimeFormat;
}

export interface WidgetDayRecords {
  /** 그날이 든 달과 주의 완료 기록 */
  completions: readonly WidgetDayCompletion[];
  yearCompleteDates: readonly DateKey[] | null;
}

export function toWidgetDay(
  summary: WidgetSummaryInput,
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
    completions: [...completions],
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
