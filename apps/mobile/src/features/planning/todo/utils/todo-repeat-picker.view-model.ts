import { type DateKey, getDayOfWeek, isSameMonthDateKey } from '@src/shared/date/date-key';
import { getDateKeyDayOfWeek } from '@src/shared/date/day-of-week';
import {
  type DateFormatContext,
  formatDateKeyLabel,
  formatYearAwareDateKeyLabel,
} from '@src/shared/date/format/date-format';
import {
  formatDaysOfWeek,
  formatRelativeDayLabel,
  getDayOfWeekLabel,
  getDayOfWeekName,
} from '@src/shared/date/format/date-labels';
import { t } from '@src/shared/i18n';
import { toLanguageOfIntlLocale } from '@src/shared/i18n/app-locales';
import type { TextColor } from '@src/shared/ui';
import { match } from 'ts-pattern';

import {
  createPresetRepeat,
  type RepeatPreview,
  type TodoRepeat,
  type TodoRepeatEnd,
  TodoRepeatPolicy,
  type TodoRepeatPreset,
} from '../domains/todo-repeat.model';
import { DAY_TYPE_COLOR, getPickerDayType } from './calendar-day.view-model';
import { formatRepeatCadence, formatRepeatSummary } from './todo-repeat-summary.view-model';

/** 날짜 다섯이 한 줄에 들어가는 폭. 글자를 키우면 그만큼 더 있어야 한다 */
const FIVE_DAYS_MIN_WIDTH = 332;

interface RepeatPresetInput {
  repeat: TodoRepeat | null;
  startDate: DateKey;
}

interface RepeatPresetRow {
  /** 누르면 정해지는 규칙 */
  repeat: TodoRepeat;
  label: string;
  hint: string | null;
  isSelected: boolean;
}

/** 자주 쓰는 규칙 한 줄. 고른 줄은 지금 규칙의 요일과 날짜를, 나머지는 시작일의 것을 적는다 */
export function getRepeatPresetRow(
  preset: TodoRepeatPreset,
  { repeat, startDate }: RepeatPresetInput,
  language: string,
): RepeatPresetRow {
  const isSelected = repeat != null && TodoRepeatPolicy.findRepeatPreset(repeat) === preset;
  const rowRepeat = isSelected ? repeat : createPresetRepeat(preset, startDate);

  return {
    repeat: rowRepeat,
    label: formatPresetLabel(preset, rowRepeat, language),
    hint: TodoRepeatPolicy.isRepeatMonthDayClamped(rowRepeat)
      ? t('todo:picker.repeatMonthEnd', { lng: language })
      : null,
    isSelected,
  };
}

function formatPresetLabel(preset: TodoRepeatPreset, repeat: TodoRepeat, language: string): string {
  const [day] = repeat.frequency === 'WEEKLY' ? repeat.weekdays : [];
  return preset === 'WEEKLY' && day != null
    ? t('todo:picker.repeatWeekly', { lng: language, day: getDayOfWeekName(day, language) })
    : formatRepeatCadence(repeat, language);
}

/** 목록에 없는 규칙만 "직접 고르기" 줄에 적는다 */
export function findCustomRepeatSummary(
  repeat: TodoRepeat | null,
  todayDateKey: DateKey,
  context: DateFormatContext,
): string | null {
  return repeat == null || TodoRepeatPolicy.findRepeatPreset(repeat) != null
    ? null
    : formatRepeatSummary(repeat, todayDateKey, context);
}

/** 고르는 규칙을 읽어 주는 문장. 확인할 수 없으면 까닭이다 */
export function formatRepeatSentence(
  repeat: TodoRepeat | null,
  preview: RepeatPreview | null,
  language: string,
): string {
  if (repeat == null) {
    return t('todo:picker.selectDays', { lng: language });
  }
  if (preview?.count === 0) {
    return t('todo:picker.noOccurrence', { lng: language });
  }
  const days = repeat.frequency === 'WEEKLY' ? formatDaysOfWeek(repeat.weekdays, language) : '';

  return match(TodoRepeatPolicy.getRepeatKind(repeat))
    .with('DAILY', () => t('todo:repeat.sentence.DAILY', { lng: language }))
    .with('WEEKDAYS', () => t('todo:repeat.sentence.WEEKDAYS', { lng: language }))
    .with('WEEKENDS', () => t('todo:repeat.sentence.WEEKENDS', { lng: language }))
    .with('WEEKLY', () => t('todo:repeat.sentence.WEEKLY', { lng: language, days }))
    .with('BIWEEKLY', () => t('todo:repeat.sentence.BIWEEKLY', { lng: language, days }))
    .with('MONTHLY', () =>
      t('todo:repeat.sentence.MONTHLY', {
        lng: language,
        day: repeat.frequency === 'MONTHLY' ? repeat.monthDay : 0,
      }),
    )
    .exhaustive();
}

/** "언제까지"에서 고를 것. 시작하기 전과 지난날은 끝으로 고를 수 없다 */
export function getRepeatEndOptions(
  end: TodoRepeatEnd,
  { startDate, todayDateKey }: { startDate: DateKey; todayDateKey: DateKey },
): { isForever: boolean; date: DateKey | null; minimum: DateKey } {
  return {
    isForever: end.type === 'NEVER',
    date: end.type === 'UNTIL' ? end.date : null,
    minimum: startDate < todayDateKey ? todayDateKey : startDate,
  };
}

/** 실 한 토막. 끊긴 토막은 사이에 보이지 않는 회차가 있고, 옅어지는 토막은 뒤로도 이어진다 */
export type RepeatThread = 'none' | 'solid' | 'dotted' | 'fading';

export interface RepeatPreviewDay {
  dateKey: DateKey;
  label: string;
  dayOfWeekLabel: string;
  dayOfWeekColor: TextColor;
  isLast: boolean;
  before: RepeatThread;
  after: RepeatThread;
}

interface RepeatPreviewLine {
  days: RepeatPreviewDay[];
  accessibilityLabel: string;
}

/** 창이 좁거나 글자가 크면 넷만 보인다 */
export function getRepeatPreviewDayCount(windowWidth: number, fontScaleRatio: number): 4 | 5 {
  return windowWidth / fontScaleRatio < FIVE_DAYS_MIN_WIDTH ? 4 : 5;
}

/** 앞으로의 회차를 실에 꿴 매듭으로. 다 보이지 않으면 마지막 자리에 끝나는 날을 놓는다 */
export function getRepeatPreviewLine(
  { dateKeys, lastDateKey, count }: RepeatPreview,
  { dayCount, todayDateKey }: { dayCount: number; todayDateKey: DateKey },
  context: DateFormatContext,
): RepeatPreviewLine {
  const language = toLanguageOfIntlLocale(context.locale);
  const hasHiddenDays = lastDateKey != null && count != null && dayCount < count;
  const shownKeys = hasHiddenDays
    ? [...dateKeys.slice(0, dayCount - 1), lastDateKey]
    : dateKeys.slice(0, dayCount);
  const lastIndex = shownKeys.length - 1;
  const isEndless = count == null;

  return {
    days: shownKeys.map((dateKey, index) => ({
      dateKey,
      label: formatPreviewDate(dateKey, shownKeys[index - 1] ?? null, { todayDateKey, context }),
      dayOfWeekLabel: getDayOfWeekLabel(getDateKeyDayOfWeek(dateKey), language),
      dayOfWeekColor:
        DAY_TYPE_COLOR[
          getPickerDayType({
            dayOfWeek: getDayOfWeek(dateKey),
            isSelected: false,
            isToday: false,
          })
        ],
      isLast: !isEndless && index === lastIndex,
      before: getThread(index - 1, { lastIndex, hasHiddenDays, isEndless }),
      after: getThread(index, { lastIndex, hasHiddenDays, isEndless }),
    })),
    accessibilityLabel: t(isEndless ? 'todo:picker.repeatNext' : 'todo:picker.repeatNextEnds', {
      lng: language,
      dates: shownKeys
        .map((dateKey) => formatYearAwareDateKeyLabel(dateKey, todayDateKey, context))
        .join(', '),
    }),
  };
}

interface ThreadLineShape {
  lastIndex: number;
  hasHiddenDays: boolean;
  isEndless: boolean;
}

/** index번째 매듭 바로 뒤의 토막 */
function getThread(
  index: number,
  { lastIndex, hasHiddenDays, isEndless }: ThreadLineShape,
): RepeatThread {
  if (index < 0) {
    return 'none';
  }
  if (index === lastIndex) {
    return isEndless ? 'fading' : 'none';
  }
  return hasHiddenDays && index === lastIndex - 1 ? 'dotted' : 'solid';
}

/** 오늘과 내일은 말로 쓰고, 달은 앞 날짜와 달라질 때만 적는다 */
function formatPreviewDate(
  dateKey: DateKey,
  previousDateKey: DateKey | null,
  { todayDateKey, context }: { todayDateKey: DateKey; context: DateFormatContext },
): string {
  const isMonthKnown = previousDateKey != null && isSameMonthDateKey(previousDateKey, dateKey);
  return (
    formatRelativeDayLabel(dateKey, todayDateKey, context) ??
    formatDateKeyLabel(dateKey, isMonthKnown ? 'day' : 'monthDay', context)
  );
}
