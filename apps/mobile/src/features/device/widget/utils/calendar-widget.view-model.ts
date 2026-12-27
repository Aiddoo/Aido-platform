import {
  DailyCompletionPolicy,
  type DailyCompletionSummary,
} from '@src/features/planning/todo/domains/daily-completion.model';
import {
  type DateKey,
  getCalendarWeek,
  getDayOfMonth,
  getMonthCalendarWeekStartDateKeys,
  getWeekDateKeys,
  isSameMonthDateKey,
} from '@src/shared/date/date-key';
import { type DateFormatContext, formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import { orderBy } from 'es-toolkit';
import { match } from 'ts-pattern';

import {
  type WidgetDayCompletion,
  WidgetSnapshotDayPolicy,
  type WidgetSnapshotStatus,
} from '../domains/widget-snapshot.model';
import type {
  CalendarWidgetDay,
  CalendarWidgetProps,
} from '../schemas/calendar-widget-props-payload.schema';
import type { WidgetProps } from '../schemas/widget-props-payload.schema';
import type { StoredWidgetDay } from '../schemas/widget-snapshot-storage.schema';

/** 달력 칸은 날짜 key만 그린다. 날짜 key는 시간대와 상관없이 같은 날이라 고정 시간대로 읽는다 */
const CALENDAR_TIMEZONE = 'UTC';
/** 하루는 이어 온 것이 아니라 이틀부터 적는다 */
const MIN_STREAK_DAYS = 2;

/** 다 한 날인지는 앱 달력과 같은 규칙으로 정한다 */
export function toWidgetDayCompletion(completion: DailyCompletionSummary): WidgetDayCompletion {
  return {
    date: completion.date,
    status: DailyCompletionPolicy.getStatus(completion) === 'complete' ? 'complete' : 'remaining',
  };
}

/** 그날이 든 달의 완료 기록. 그날은 방금 받은 요약의 수가 달력 조회보다 새것이라 요약으로 정한다 */
export function getWidgetMonthCompletions(
  summary: { date: DateKey; totalTodos: number; isComplete: boolean },
  completions: readonly WidgetDayCompletion[],
): WidgetDayCompletion[] {
  const otherDays = completions.filter(
    ({ date }) => date !== summary.date && isSameMonthDateKey(date, summary.date),
  );
  if (summary.totalTodos === 0) {
    return otherDays;
  }
  const summaryDay: WidgetDayCompletion = {
    date: summary.date,
    status: summary.isComplete ? 'complete' : 'remaining',
  };
  return orderBy([...otherDays, summaryDay], [(completion) => completion.date], ['asc']);
}

/** 달력 위젯. 남은 수·다음 할 일·주소는 같은 날의 오늘 위젯(todayProps)과 한 값을 쓴다 */
export function getCalendarWidgetProps(
  day: StoredWidgetDay,
  status: WidgetSnapshotStatus,
  todayProps: WidgetProps,
): CalendarWidgetProps {
  const context: DateFormatContext = {
    locale: APP_LOCALES[day.locale].intlLocale,
    timezone: CALENDAR_TIMEZONE,
  };
  const isCurrent = status === 'data' || status === 'empty';

  return {
    state: status,
    monthLabel: formatDateKeyLabel(day.date, 'month', context),
    longMonthLabel: formatDateKeyLabel(day.date, 'longMonth', context),
    weekdayLabels: getWeekDateKeys(getCalendarWeek(day.date).startDateKey).map((dateKey) =>
      formatDateKeyLabel(dateKey, 'weekdayInitial', context),
    ),
    weeks: getCalendarWeeks(day, isCurrent),
    completeDays: isCurrent ? getCompleteDays(day) : undefined,
    summary: getCalendarSummary(day, status, todayProps),
    streakLabel:
      isCurrent && MIN_STREAK_DAYS <= day.currentStreak ? day.strings.streakLabel : undefined,
    nextTodo: status === 'data' ? todayProps.topTodos.find((todo) => !todo.completed) : undefined,
    stateTitle: todayProps.stateTitle,
    stateCta: status === 'data' ? (todayProps.allDoneCta ?? '') : todayProps.stateCta,
    addTodoLabel: todayProps.addTodoLabel,
    openAppUrl: todayProps.openAppUrl,
    addTodoUrl: isCurrent ? todayProps.addTodoUrl : undefined,
  };
}

/** 다 한 날은 같은 줄의 이웃한 다 한 날과 띠로 잇는다. 지난 값(isCurrent 거짓)은 오늘과 남은 날을 표시하지 않는다 */
function getCalendarWeeks(day: StoredWidgetDay, isCurrent: boolean): CalendarWidgetDay[][] {
  const completeDates = new Set(WidgetSnapshotDayPolicy.getCompleteDates(day));
  const remainingDates = new Set(
    day.completions
      .filter(({ date, status }) => status === 'remaining' && day.date <= date)
      .map(({ date }) => date),
  );
  const isCompleteInMonth = (dateKey: DateKey | undefined) =>
    dateKey != null && isSameMonthDateKey(dateKey, day.date) && completeDates.has(dateKey);

  const getTone = (dateKey: DateKey): CalendarWidgetDay['tone'] => {
    if (!isSameMonthDateKey(dateKey, day.date)) {
      return 'outside';
    }
    if (completeDates.has(dateKey)) {
      return 'complete';
    }
    return isCurrent && remainingDates.has(dateKey) ? 'remaining' : 'plain';
  };

  return getMonthCalendarWeekStartDateKeys(day.date).map((weekStartDateKey) => {
    const weekDateKeys = getWeekDateKeys(weekStartDateKey);
    return weekDateKeys.map((dateKey, index) => {
      const isComplete = isCompleteInMonth(dateKey);
      return {
        date: dateKey,
        dayLabel: String(getDayOfMonth(dateKey)),
        tone: getTone(dateKey),
        isToday: isCurrent && dateKey === day.date,
        joinsPrevious: isComplete && isCompleteInMonth(weekDateKeys[index - 1]),
        joinsNext: isComplete && isCompleteInMonth(weekDateKeys[index + 1]),
      };
    });
  });
}

function getCompleteDays(day: StoredWidgetDay): CalendarWidgetProps['completeDays'] {
  const count = String(WidgetSnapshotDayPolicy.getCompleteDates(day).length);
  if (count === '0') {
    return undefined;
  }
  return { count, label: day.strings.completeDaysTemplate?.replace('{count}', count) ?? count };
}

function getCalendarSummary(
  day: StoredWidgetDay,
  status: WidgetSnapshotStatus,
  todayProps: WidgetProps,
): string {
  const { strings } = day;
  return match(status)
    .with('loggedOut', () => strings.loggedOutCta)
    .with('stale', () => strings.staleTitle)
    .with('empty', () => strings.calendarEmptyLabel ?? strings.emptyTitle)
    .with('data', () =>
      todayProps.isComplete
        ? (strings.calendarAllDoneLabel ?? strings.allDoneLabel)
        : (todayProps.remaining?.label ?? strings.progressTitle),
    )
    .exhaustive();
}
