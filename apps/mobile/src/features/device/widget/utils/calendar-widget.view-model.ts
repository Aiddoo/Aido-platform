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

import { fillWidgetCount, toTodayWidgetProps } from '../apis/today-widget-props.mapper';
import {
  type WidgetDayCompletion,
  WidgetSnapshotDayPolicy,
  type WidgetSnapshotStatus,
} from '../domains/widget-snapshot.model';
import type { WidgetDay } from '../schemas/widget-day-payload.schema';
import type {
  CalendarWidgetDay,
  CalendarWidgetProps,
} from '../schemas/widget-props-payload.schema';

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

/** 그날이 든 달과 주의 완료 기록. 그날은 방금 받은 요약의 수가 달력 조회보다 새것이라 요약으로 정한다 */
export function getWidgetCompletions(
  summary: { date: DateKey; totalTodos: number; isComplete: boolean },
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
  const summaryDay: WidgetDayCompletion = {
    date: summary.date,
    status: summary.isComplete ? 'complete' : 'remaining',
  };
  return orderBy([...otherDays, summaryDay], [(completion) => completion.date], ['asc']);
}

export function getDateLabelContext(day: WidgetDay): DateFormatContext {
  return { locale: APP_LOCALES[day.locale].intlLocale, timezone: CALENDAR_TIMEZONE };
}

/** 달력 위젯. 남은 수·다음 할 일·주소는 오늘 위젯과 같은 값을 쓴다 */
export function getCalendarWidgetProps(
  day: WidgetDay,
  status: WidgetSnapshotStatus,
  appScheme: string,
): CalendarWidgetProps {
  const { openAppUrl, addTodo, remaining, todos } = toTodayWidgetProps(day, status, appScheme);
  const context = getDateLabelContext(day);
  const isCurrent = status === 'data' || status === 'empty';
  const { startDateKey } = getCalendarWeek(day.date);

  return {
    kind: 'calendar',
    notice: status === 'loggedOut' ? { kind: status, ...day.strings.loggedOut } : undefined,
    openAppUrl,
    addTodo: isCurrent ? addTodo : undefined,
    monthLabel: formatDateKeyLabel(day.date, 'month', context),
    longMonthLabel: formatDateKeyLabel(day.date, 'longMonth', context),
    weekdayLabels: getWeekDateKeys(startDateKey).map((dateKey) =>
      formatDateKeyLabel(dateKey, 'weekdayInitial', context),
    ),
    weeks: getMonthCalendarWeekStartDateKeys(day.date).map((weekStartDateKey) =>
      getWeek(day, weekStartDateKey, {
        isCurrent,
        isShown: (dateKey) => isSameMonthDateKey(dateKey, day.date),
      }),
    ),
    thisWeek: getWeek(day, startDateKey, { isCurrent, isShown: () => true }),
    completeDays: isCurrent ? getCompleteDays(day) : undefined,
    summary: getSummary(day, status, remaining.label),
    streakLabel: isCurrent && MIN_STREAK_DAYS <= day.currentStreak ? day.strings.streak : undefined,
    nextTodo: isCurrent ? todos.find((todo) => !todo.completed) : undefined,
    footnote: getFootnote(day, status),
  };
}

interface WeekOptions {
  /** 지난 값이면 오늘과 남은 날을 표시하지 않는다 */
  isCurrent: boolean;
  isShown: (dateKey: DateKey) => boolean;
}

/** 다 한 날은 같은 줄의 이웃한 다 한 날과 띠로 잇는다 */
function getWeek(
  day: WidgetDay,
  weekStartDateKey: DateKey,
  { isCurrent, isShown }: WeekOptions,
): CalendarWidgetDay[] {
  const completeDates = new Set(WidgetSnapshotDayPolicy.getCompleteDates(day));
  const remainingDates = new Set(
    day.completions
      .filter(({ date, status }) => status === 'remaining' && day.date <= date)
      .map(({ date }) => date),
  );
  const isCompleteShown = (dateKey: DateKey | undefined) =>
    dateKey != null && isShown(dateKey) && completeDates.has(dateKey);

  const getTone = (dateKey: DateKey): CalendarWidgetDay['tone'] => {
    if (!isShown(dateKey)) {
      return 'outside';
    }
    if (completeDates.has(dateKey)) {
      return 'complete';
    }
    return isCurrent && remainingDates.has(dateKey) ? 'remaining' : 'plain';
  };

  const weekDateKeys = getWeekDateKeys(weekStartDateKey);
  return weekDateKeys.map((dateKey, index) => {
    const isComplete = isCompleteShown(dateKey);
    return {
      date: dateKey,
      dayLabel: String(getDayOfMonth(dateKey)),
      tone: getTone(dateKey),
      isToday: isCurrent && dateKey === day.date,
      joinsPrevious: isComplete && isCompleteShown(weekDateKeys[index - 1]),
      joinsNext: isComplete && isCompleteShown(weekDateKeys[index + 1]),
    };
  });
}

function getCompleteDays(day: WidgetDay): CalendarWidgetProps['completeDays'] {
  const completeDayCount = WidgetSnapshotDayPolicy.getCompleteDatesInMonth(day).length;
  if (completeDayCount === 0) {
    return undefined;
  }
  const count = String(completeDayCount);
  return { count, label: fillWidgetCount(day.strings.calendar.completeDays, count) };
}

function getSummary(day: WidgetDay, status: WidgetSnapshotStatus, remainingLabel: string): string {
  const { strings } = day;
  return match(status)
    .with('loggedOut', () => strings.loggedOut.cta)
    .with('stale', () => strings.stale.title)
    .with('empty', () => strings.calendar.empty)
    .with('data', () =>
      WidgetSnapshotDayPolicy.isAllDone(day) ? strings.calendar.allDone : remainingLabel,
    )
    .exhaustive();
}

function getFootnote({ strings }: WidgetDay, status: WidgetSnapshotStatus): string {
  return match(status)
    .with('loggedOut', () => strings.loggedOut.cta)
    .with('stale', () => strings.stale.cta)
    .with('empty', () => strings.empty.cta)
    .with('data', () => strings.allDone.cta)
    .exhaustive();
}
