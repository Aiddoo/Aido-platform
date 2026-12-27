import { DAYS_OF_WEEK, type DayOfWeek, TODO_REPEAT_MONTH_DAY_MAX } from '@aido/api/vocabulary';
import { DAYS_PER_WEEK, MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  type DateKey,
  getMonthEndDateKey,
  getMonthStartDateKey,
  getMondayOfDateKey,
  getYearOfDateKey,
  isDateKey,
} from '@src/shared/date/date-key';
import { getDateKeyDayOfWeek, sortDaysOfWeek } from '@src/shared/date/day-of-week';

import type { TodoRepeat } from './todo-repeat.model';

// "3:16"은 성경 구절·비율·점수일 수 있다. 정각과 30분은 시각으로만 쓴다
const CLOCK_ONLY_MINUTES = new Set(['00', '30']);
const NOON_HOUR = 12;
// "밤 5시"는 새벽이고 "밤 6시"는 저녁이다
const NIGHT_END_HOUR = 6;
// "낮 10시"부터는 오전이고 "낮 2시"는 오후다
const FIRST_DAYTIME_HOUR = 10;

/** 제목에서 날짜·시각·반복으로 읽은 글 한 덩어리 */
export interface TitleWord {
  start: number;
  end: number;
  text: string;
  groups: readonly (string | undefined)[];
}

export type TitleMeridiem = 'AM' | 'PM';

/** 자정을 넘긴 시각이 어느 날인지 가르는 말. 언어 파일은 썼는지만 알리고 날은 `written-schedule`이 정한다 */
export type TitleNightPart = 'NIGHT' | 'DAWN';

type WordGroups = readonly (string | undefined)[];

/** 언어 파일이 순서대로 적는 규칙 한 줄. 앞 규칙이 먼저 읽힌다 */
export interface WrittenRepeatRule {
  expression: RegExp;
  read: (groups: WordGroups) => TodoRepeat | null;
}

export interface WrittenDateRule {
  expression: RegExp;
  isToday?: true;
  isNearestWeekday?: true;
  read: (groups: WordGroups, todayKey: DateKey) => DateKey | null;
}

export interface TitleWordEdges {
  before: RegExp;
  after: RegExp;
}

/** 지금부터 센 시각("2시간 뒤"). 분으로 돌려준다 */
export interface WrittenDelayRule {
  expression: RegExp;
  read: (groups: WordGroups) => number;
}

export interface SpokenTime {
  word: TitleWord;
  hour: number;
  minute: number;
  meridiem: TitleMeridiem | null;
  nightPart: TitleNightPart | null;
  /** 시각과 떨어뜨려 쓴 때("오늘 밤 축구 1시"의 "밤"). 시각에 붙여 썼으면 `word`에 들어 있어 null이다 */
  periodWord: TitleWord | null;
}

/** 오전·오후를 안 쓴 시각의 때를 알려 주는 말. "7시 저녁 약속"은 오후 7시다 */
export interface DayPartHints {
  morning: RegExp;
  evening: RegExp;
}

/** 아직 다 쓰지 않은 마지막 낱말을 걷어 낸 글 */
export interface TextBeforeUnfinishedWord {
  text: string;
  /** 걷어 낸 글자가 앞 낱말의 뒷부분인지("7p"의 p). 아니면 새로 쓰기 시작한 낱말이다 */
  isPartOfLastWord: boolean;
}

/** 언어 하나의 말. 읽는 순서는 `written-schedule.model.ts` 하나이고 언어 파일은 그 나라 말만 적는다 */
export interface TitleGrammar {
  repeatRules: readonly WrittenRepeatRule[];
  dateRules: readonly WrittenDateRule[];
  delayRules: readonly WrittenDelayRule[];
  findSpokenTime: (title: string, dayWord: TitleWord | null) => SpokenTime | null;
  /** 기간이나 읽지 못한 반복이 남아 날짜 하나로 옮길 수 없는 글 */
  isLeftAsWritten: (rest: string) => boolean;
  /** 규칙이 읽지 못한 날짜가 있는 글. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다 */
  isDateLeftUnread: (title: string) => boolean;
  neighborDates: TitleWordEdges;
  timeRange: TitleWordEdges;
  /** 시작과 끝을 함께 쓴 시각("3시부터 5시까지"). 하나로 옮기지 못해도 날짜를 놓친 글은 아니다 */
  timeSpan: RegExp;
  /** 두 날짜나 시각을 한 기간으로 잇는 사이의 말("Monday to Wednesday") */
  spanJoin: RegExp;
  /** 언제인지 썼지만 날짜 하나로 옮기지 못하는 말("다음 주에", "크리스마스에") */
  vagueDay: RegExp;
  dayPartHints: DayPartHints;
}

// 낱말 앞은 문장 처음이나 공백이어야 한다. 이름 속 글자("3시리즈")를 읽지 않는다
export function findTitleWord(title: string, expression: RegExp): TitleWord | null {
  const found = expression.exec(title);
  if (found == null) {
    return null;
  }
  const [, lead = '', text = '', ...groups] = found;
  const start = found.index + lead.length;
  return { start, end: start + text.length, text, groups };
}

interface SeparatePeriodExpressions {
  /** 날짜나 반복 바로 뒤의 때 */
  afterDay: RegExp;
  /** 날짜가 없어도 조사가 붙어 때로만 읽히는 말("밤에") */
  withParticle: RegExp;
}

/** 시각과 떨어뜨려 쓴 때를 찾는다 */
export function findSeparatePeriod(
  title: string,
  dayWord: TitleWord | null,
  { afterDay, withParticle }: SeparatePeriodExpressions,
): TitleWord | null {
  const dayEnd = dayWord?.end ?? 0;
  const found = dayWord == null ? null : findTitleWord(title.slice(dayEnd), afterDay);
  return found == null
    ? findTitleWord(title, withParticle)
    : { ...found, start: found.start + dayEnd, end: found.end + dayEnd };
}

// 자리를 지켜야 읽은 글의 위치가 원래 제목과 맞는다
const MASK_CHARACTER = '□';

/** 글자 수를 지킨 채 가린 글. 규칙이 다시 읽지 않는다 */
export function createMaskedText(text: string): string {
  return MASK_CHARACTER.repeat(text.length);
}

export function getTextBetweenWords(title: string, word: TitleWord, other: TitleWord): string {
  return word.end <= other.start
    ? title.slice(word.end, other.start)
    : title.slice(other.end, word.start);
}

export function isNextToWord(title: string, word: TitleWord, other: TitleWord): boolean {
  return /^[\s,]*$/u.test(getTextBetweenWords(title, word, other));
}

/** "3:16"처럼 오전·오후 없이 숫자로만 쓴 글이 시각인지. 날짜 바로 옆에 썼으면 시각이다 */
export function isClockNotation(
  title: string,
  word: TitleWord,
  {
    hourText,
    minuteText,
    dayWord,
  }: { hourText: string; minuteText: string; dayWord: TitleWord | null },
): boolean {
  return (
    isTwentyFourHourText(hourText) ||
    CLOCK_ONLY_MINUTES.has(minuteText) ||
    (dayWord != null && isNextToWord(title, word, dayWord))
  );
}

/** "08:30"처럼 0을 앞에 붙이면 24시간제라 오후로 바꿔 읽지 않는다 */
export function isTwentyFourHourText(hourText: string): boolean {
  return /^0\d$/u.test(hourText);
}

/** 글에 쓴 때가 먼저다. 안 썼으면 "08:30"처럼 0을 붙인 시각만 오전이다 */
export function findTimeMeridiem({
  written,
  isTwentyFourHour,
}: {
  written: TitleMeridiem | null;
  isTwentyFourHour: boolean;
}): TitleMeridiem | null {
  return written ?? (isTwentyFourHour ? 'AM' : null);
}

/** 저녁에 시작한 밤이 자정을 넘긴 시(0~23)인지 */
export function isNightHourAfterMidnight(hour: number): boolean {
  return hour < NIGHT_END_HOUR;
}

/** "밤 1시"는 새벽이고 "밤 12시"는 자정이다 */
export function getNightMeridiem(hour: number): TitleMeridiem {
  return isNightHourAfterMidnight(hour % NOON_HOUR) ? 'AM' : 'PM';
}

/** "낮 11시"는 오전이다 */
export function getDaytimeMeridiem(hour: number): TitleMeridiem {
  return FIRST_DAYTIME_HOUR <= hour && hour < NOON_HOUR ? 'AM' : 'PM';
}

const AM_PM_TIME = '(\\d{1,2})(?::(\\d{2}))?\\s?([ap])\\.?m\\.?(?![a-z])';

/** 한국어·일본어 제목에도 쓰는 "3pm"·"3:30 PM" */
export function findAmPmTime(title: string): SpokenTime | null {
  const word = findTitleWord(title, new RegExp(`(^|[^\\d:.])(${AM_PM_TIME})`, 'iu'));
  if (word == null) {
    return null;
  }
  const [hourText = '', minuteText = '0', letter = ''] = word.groups;
  return {
    word,
    hour: Number(hourText),
    minute: Number(minuteText),
    meridiem: letter.toLowerCase() === 'a' ? 'AM' : 'PM',
    nightPart: null,
    periodWord: null,
  };
}

export function createDailyRepeat(): TodoRepeat {
  return { frequency: 'DAILY', end: { type: 'NEVER' } };
}

export function createWeeklyRepeat(weekdays: readonly DayOfWeek[], interval: 1 | 2): TodoRepeat {
  return {
    frequency: 'WEEKLY',
    interval,
    weekdays: sortDaysOfWeek(weekdays),
    end: { type: 'NEVER' },
  };
}

function createMonthlyRepeat(monthDay: number): TodoRepeat {
  return { frequency: 'MONTHLY', monthDay, end: { type: 'NEVER' } };
}

/** 월요일에 시작하는 그 주의 요일 */
export function calculateDateKeyInWeek(
  todayKey: DateKey,
  { weekday, weeksAhead }: { weekday: DayOfWeek; weeksAhead: number },
): DateKey {
  return addDaysToDateKey(
    getMondayOfDateKey(todayKey),
    weeksAhead * DAYS_PER_WEEK + DAYS_OF_WEEK.indexOf(weekday),
  );
}

/** 오늘을 포함해 가장 가까운 그 요일 */
export function calculateNearestWeekdayDateKey(todayKey: DateKey, weekday: DayOfWeek): DateKey {
  const daysAhead =
    DAYS_OF_WEEK.indexOf(weekday) - DAYS_OF_WEEK.indexOf(getDateKeyDayOfWeek(todayKey));
  return addDaysToDateKey(todayKey, (daysAhead + DAYS_PER_WEEK) % DAYS_PER_WEEK);
}

interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

function findDateKey({ year, month, day }: CalendarDate): DateKey | null {
  const dateKey = [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-');
  return isDateKey(dateKey) ? dateKey : null;
}

/** 해까지 쓴 날짜("2026-12-25"). 어느 나라나 해를 먼저 쓰면 월·일 차례다 */
export function createFullDateRule(): WrittenDateRule {
  return {
    expression: /(^|[\s,])((20\d{2})[-./](\d{1,2})[-./](\d{1,2}))(?=[\s,]|$)/u,
    read: ([year, month, day], todayKey) =>
      findUpcomingDateKey(todayKey, {
        year: Number(year),
        month: Number(month),
        day: Number(day),
      }),
  };
}

export function findUpcomingDateKey(todayKey: DateKey, written: CalendarDate): DateKey | null {
  const dateKey = findDateKey(written);
  return dateKey != null && todayKey <= dateKey ? dateKey : null;
}

/** 함께 쓴 요일이 날짜와 다르면 둘 중 하나를 잘못 쓴 글이라 읽지 않는다("12월 25일(월)") */
export function findDateKeyOnWeekday(
  dateKey: DateKey | null,
  weekday: DayOfWeek | null,
): DateKey | null {
  const isMatched =
    dateKey != null && (weekday ?? getDateKeyDayOfWeek(dateKey)) === getDateKeyDayOfWeek(dateKey);
  return isMatched ? dateKey : null;
}

/** 달을 먼저 쓰는 언어의 "12/25". 요일이나 시각이 붙지 않으면 분수일 수 없는 날만 읽는다 */
export function findSlashDateKey(
  todayKey: DateKey,
  {
    month,
    day,
    weekday,
    isTimed,
  }: { month: number; day: number; weekday: DayOfWeek | null; isTimed: boolean },
): DateKey | null {
  // "3/4"·"1/2"는 분수일 수 있다. 달보다 큰 수가 와야 날짜로만 읽힌다
  const isDate = weekday != null || isTimed || day > MONTHS_PER_YEAR;
  return isDate
    ? findDateKeyOnWeekday(findMonthDayDateKey(todayKey, { month, day }), weekday)
    : null;
}

// 해를 안 쓴 날짜는 올해이고, 이미 지났으면 내년이다. 없는 날(2월 30일)은 읽지 않는다
export function findMonthDayDateKey(
  todayKey: DateKey,
  { month, day }: Pick<CalendarDate, 'month' | 'day'>,
): DateKey | null {
  const year = getYearOfDateKey(todayKey);
  const thisYear = findDateKey({ year, month, day });
  return thisYear != null && thisYear < todayKey
    ? findDateKey({ year: year + 1, month, day })
    : thisYear;
}

interface DayInMonth {
  day: number;
  /** 이번 달에서 몇 달 뒤인지 */
  monthsAhead: number;
}

function findDateKeyInMonth(todayKey: DateKey, { day, monthsAhead }: DayInMonth): DateKey | null {
  const monthStart = addMonthsToDateKey(getMonthStartDateKey(todayKey), monthsAhead);
  const dateKey = addDaysToDateKey(monthStart, day - 1);
  return 1 <= day && dateKey <= getMonthEndDateKey(monthStart) ? dateKey : null;
}

// 달을 쓴 "이번 달 3일"이 이미 지났으면 잘못 쓴 글이라 읽지 않는다
export function findUpcomingDateKeyInMonth(todayKey: DateKey, written: DayInMonth): DateKey | null {
  const dateKey = findDateKeyInMonth(todayKey, written);
  return dateKey != null && todayKey <= dateKey ? dateKey : null;
}

// 달을 안 쓴 "25일"은 이번 달이고, 이미 지났으면 다음 달이다
export function findNearestMonthlyDateKey(todayKey: DateKey, day: number): DateKey | null {
  const thisMonth = findDateKeyInMonth(todayKey, { day, monthsAhead: 0 });
  return thisMonth != null && thisMonth < todayKey
    ? findDateKeyInMonth(todayKey, { day, monthsAhead: 1 })
    : thisMonth;
}

export function findMonthlyRepeat(monthDay: number): TodoRepeat | null {
  return 1 <= monthDay && monthDay <= TODO_REPEAT_MONTH_DAY_MAX
    ? createMonthlyRepeat(monthDay)
    : null;
}
