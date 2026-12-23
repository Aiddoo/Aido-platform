import { DAYS_OF_WEEK, type DayOfWeek } from '@aido/api/vocabulary';
import type { TodoRepeat } from '@src/features/planning/todo/domains/todo-repeat.model';
import { DAYS_PER_WEEK, HOURS_PER_DAY, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  type DateKey,
  getMondayOfDateKey,
  getYearOfDateKey,
  isDateKey,
} from '@src/shared/date/date-key';
import { getDateKeyDayOfWeek, sortDaysOfWeek } from '@src/shared/date/day-of-week';

const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
const MINUTES_PER_HALF_DAY = MINUTES_PER_DAY / 2;
const NOON_HOUR = 12;
// 오전·오후를 안 쓴 다른 날의 시각. 5시까지는 오후로 읽는다("내일 3시 회의"는 15시)
const LAST_AFTERNOON_HOUR_WITHOUT_MERIDIEM = 5;
// "내일 6시"는 기상인지 저녁 약속인지 반반이라 읽지 않는다
const UNCERTAIN_HOUR_WITHOUT_MERIDIEM = 6;
// "3:16"은 성경 구절·비율·점수일 수 있다. 정각과 30분은 시각으로만 쓴다
const CLOCK_ONLY_MINUTES = new Set(['00', '30']);

/** 제목을 읽는 순간. 모델은 시계를 읽지 않아 부르는 쪽이 준다 */
export interface TitleScheduleClock {
  todayKey: DateKey;
  /** 자정부터 센 지금 */
  nowMinutes: number;
  /** 글에 날짜가 없을 때 할 일이 놓이는 날 */
  startDate: DateKey;
}

/** 제목에서 날짜·시각·반복으로 읽은 글 한 덩어리 */
export interface TitleWord {
  start: number;
  end: number;
  text: string;
  groups: readonly (string | undefined)[];
}

export interface WrittenRepeat {
  word: TitleWord;
  repeat: TodoRepeat;
}

export interface WrittenDate {
  word: TitleWord;
  dateKey: DateKey;
  /** 주를 안 쓴 요일. 오늘인데 쓴 시각이 지났으면 다음 주 그 요일이다 */
  isNearestWeekday: boolean;
}

export interface WrittenTime {
  word: TitleWord;
  minutes: number;
  /** 날짜를 안 썼고 오늘은 이미 지난 시각이라 내일로 읽는다 */
  isNextDay: boolean;
}

/** 언어별 규칙이 돌려주는 값. 제목 조립과 시작일 계산은 언어와 상관없다 */
export interface WrittenSchedule {
  repeat: WrittenRepeat | null;
  date: WrittenDate | null;
  time: WrittenTime | null;
}

export type TitleMeridiem = 'AM' | 'PM';

type WordGroups = readonly (string | undefined)[];

/** 언어 파일이 순서대로 적는 규칙 한 줄. 앞 규칙이 먼저 읽힌다 */
export interface WrittenRepeatRule {
  expression: RegExp;
  read: (groups: WordGroups) => TodoRepeat | null;
}

export interface WrittenDateRule {
  expression: RegExp;
  isNearestWeekday?: true;
  read: (groups: WordGroups, todayKey: DateKey) => DateKey | null;
}

interface WrittenClockTime {
  minute: number;
  meridiem: TitleMeridiem | null;
  /** 글에 쓴 날짜. 없으면 할 일이 놓이는 날을 본다 */
  writtenDateKey: DateKey | null;
  isRepeating: boolean;
  clock: TitleScheduleClock;
}

interface ClockMinutesRule {
  minute: number;
  meridiem: TitleMeridiem | null;
  isOnToday: boolean;
  nowMinutes: number;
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

export function findWrittenRepeat(
  title: string,
  rules: readonly WrittenRepeatRule[],
): WrittenRepeat | null {
  for (const rule of rules) {
    const word = findTitleWord(title, rule.expression);
    const repeat = word == null ? null : rule.read(word.groups);
    if (word != null && repeat != null) {
      return { word, repeat };
    }
  }
  return null;
}

export function findWrittenDate(
  title: string,
  rules: readonly WrittenDateRule[],
  todayKey: DateKey,
): WrittenDate | null {
  for (const rule of rules) {
    const word = findTitleWord(title, rule.expression);
    const dateKey = word == null ? null : rule.read(word.groups, todayKey);
    if (word != null && dateKey != null) {
      return { word, dateKey, isNearestWeekday: rule.isNearestWeekday === true };
    }
  }
  return null;
}

/** 읽은 글 바로 앞뒤에 다른 날짜나 기간이 이어지는지. 하나만 읽으면 뜻이 달라진다("12월 24일 - 26일") */
export function isWordContinued(
  title: string,
  { start, end }: TitleWord,
  { before, after }: { before: RegExp; after: RegExp },
): boolean {
  return before.test(title.slice(0, start)) || after.test(title.slice(end));
}

function isNextToWord(title: string, word: TitleWord, other: TitleWord): boolean {
  const between =
    word.end <= other.start
      ? title.slice(word.end, other.start)
      : title.slice(other.end, word.start);
  return /^[\s,]*$/u.test(between);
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

/** 오늘과 같은 요일을 쓰고 시각이 이미 지났으면 다음 주다("수요일 2시"를 수요일 3시에 쓰면) */
export function withUpcomingWeekday(
  date: WrittenDate | null,
  time: WrittenTime | null,
  clock: TitleScheduleClock,
): WrittenDate | null {
  if (date == null || time == null || !date.isNearestWeekday) {
    return date;
  }
  const isPast = date.dateKey === clock.todayKey && time.minutes <= clock.nowMinutes;
  return isPast ? { ...date, dateKey: addDaysToDateKey(date.dateKey, DAYS_PER_WEEK) } : date;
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

export function createMonthlyRepeat(monthDay: number): TodoRepeat {
  return { frequency: 'MONTHLY', monthDay, end: { type: 'NEVER' } };
}

// 주를 안 쓰면 오늘을 포함해 가장 가까운 그 요일, 쓰면 월요일에 시작하는 그 주의 요일이다
export function calculateWeekdayDateKey(
  todayKey: DateKey,
  weekday: DayOfWeek,
  weeksAhead: number | null,
): DateKey {
  const mondayOffset = DAYS_OF_WEEK.indexOf(weekday);
  if (weeksAhead != null) {
    return addDaysToDateKey(
      getMondayOfDateKey(todayKey),
      weeksAhead * DAYS_PER_WEEK + mondayOffset,
    );
  }
  const todayOffset = DAYS_OF_WEEK.indexOf(getDateKeyDayOfWeek(todayKey));
  return addDaysToDateKey(todayKey, (mondayOffset - todayOffset + DAYS_PER_WEEK) % DAYS_PER_WEEK);
}

export function findDateKey(year: number, month: number, day: number): DateKey | null {
  const dateKey = [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-');
  return isDateKey(dateKey) ? dateKey : null;
}

// 해를 안 쓴 날짜는 올해이고, 이미 지났으면 내년이다. 없는 날(2월 30일)은 읽지 않는다
export function findMonthDayDateKey(todayKey: DateKey, month: number, day: number): DateKey | null {
  const year = getYearOfDateKey(todayKey);
  const thisYear = findDateKey(year, month, day);
  return thisYear != null && thisYear < todayKey ? findDateKey(year + 1, month, day) : thisYear;
}

function findDefaultMeridiemMinutes(hour: number, minute: number): number | null {
  if (hour === UNCERTAIN_HOUR_WITHOUT_MERIDIEM) {
    return null;
  }
  const morning = (hour % NOON_HOUR) * MINUTES_PER_HOUR + minute;
  return hour <= LAST_AFTERNOON_HOUR_WITHOUT_MERIDIEM ? morning + MINUTES_PER_HALF_DAY : morning;
}

function findClockMinutes(
  hour: number,
  { minute, meridiem, isOnToday, nowMinutes }: ClockMinutesRule,
): number | null {
  const morning = (hour % NOON_HOUR) * MINUTES_PER_HOUR + minute;
  const afternoon = morning + MINUTES_PER_HALF_DAY;
  if (hour > NOON_HOUR || hour === 0) {
    return hour * MINUTES_PER_HOUR + minute;
  }
  if (meridiem != null) {
    return meridiem === 'AM' ? morning : afternoon;
  }
  if (hour === NOON_HOUR) {
    return afternoon;
  }
  if (!isOnToday) {
    return findDefaultMeridiemMinutes(hour, minute);
  }
  if (morning > nowMinutes) {
    return morning;
  }
  return afternoon > nowMinutes ? afternoon : findDefaultMeridiemMinutes(hour, minute);
}

// 오전·오후를 안 쓴 시각은 오늘이면 아직 안 지난 쪽으로 읽는다. 둘 다 지났으면 내일이다
export function findWrittenClockTime(
  hour: number,
  { minute, meridiem, writtenDateKey, isRepeating, clock }: WrittenClockTime,
): Pick<WrittenTime, 'minutes' | 'isNextDay'> | null {
  if (!(0 <= hour && hour < HOURS_PER_DAY && 0 <= minute && minute < MINUTES_PER_HOUR)) {
    return null;
  }
  const isOnToday = !isRepeating && (writtenDateKey ?? clock.startDate) === clock.todayKey;
  const minutes = findClockMinutes(hour, {
    minute,
    meridiem,
    isOnToday,
    nowMinutes: clock.nowMinutes,
  });
  if (minutes == null) {
    return null;
  }
  return {
    minutes,
    isNextDay: writtenDateKey == null && isOnToday && minutes <= clock.nowMinutes,
  };
}

// "2시간 뒤"처럼 지금부터 센 시각. 자정을 넘기면 날짜도 넘어간다
export function calculateTimeAfterMinutes(
  minutesFromNow: number,
  clock: TitleScheduleClock,
): { dateKey: DateKey; minutes: number } {
  const total = clock.nowMinutes + minutesFromNow;
  return {
    dateKey: addDaysToDateKey(clock.todayKey, Math.floor(total / MINUTES_PER_DAY)),
    minutes: total % MINUTES_PER_DAY,
  };
}
