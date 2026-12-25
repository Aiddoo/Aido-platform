import { DAYS_PER_WEEK, HOURS_PER_DAY, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';

import {
  createMaskedText,
  type DayPartHints,
  findTitleWord,
  getTextBetweenWords,
  isNextToWord,
  isNightHourAfterMidnight,
  type TitleGrammar,
  type TitleMeridiem,
  type TitleNightPart,
  type TitleWord,
  type TitleWordEdges,
  type WrittenDateRule,
  type WrittenDelayRule,
  type WrittenRepeatRule,
} from './title-schedule-grammar.model';
import { type TodoRepeat, TodoRepeatPolicy } from './todo-repeat.model';

const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
const MINUTES_PER_HALF_DAY = MINUTES_PER_DAY / 2;
const NOON_HOUR = 12;
// 오전·오후를 안 쓴 다른 날의 시각. 5시까지는 오후로 읽는다("내일 3시 회의"는 15시)
const LAST_AFTERNOON_HOUR_WITHOUT_MERIDIEM = 5;
// "3시 저녁 준비"와 "10시 저녁 장보기"의 시각은 저녁이 아니다
const EVENING_HOURS = { first: 5, last: 9 };
const FIRST_MORNING_HOUR = 3;
// "내일 6시"는 기상인지 저녁 약속인지 반반이라 읽지 않는다
const UNCERTAIN_HOUR_WITHOUT_MERIDIEM = 6;
const EVENING_START_MINUTES = 18 * MINUTES_PER_HOUR;

/** 제목을 읽는 순간. 모델은 시계를 읽지 않아 부르는 쪽이 준다 */
export interface TitleScheduleClock {
  todayKey: DateKey;
  /** 자정부터 센 지금 */
  nowMinutes: number;
  /** 글에 날짜가 없을 때 할 일이 놓이는 날 */
  startDate: DateKey;
}

interface WrittenRepeat {
  word: TitleWord;
  repeat: TodoRepeat;
}

interface WrittenDate {
  word: TitleWord;
  dateKey: DateKey;
  /** 주를 안 쓴 요일. 오늘인데 쓴 시각이 지났으면 다음 주 그 요일이다 */
  isNearestWeekday: boolean;
  /** "10월 28일"이 아니라 "오늘"이라고 썼다 */
  isToday: boolean;
}

interface WrittenTime {
  word: TitleWord;
  periodWord: TitleWord | null;
  minutes: number;
  /** 시각까지 보고 옮긴 날("오늘 밤 1시"의 내일). 글에 쓴 날이나 할 일이 놓이는 날 그대로면 null이다 */
  movedDateKey: DateKey | null;
}

export interface WrittenSchedule {
  repeat: WrittenRepeat | null;
  date: WrittenDate | null;
  time: WrittenTime | null;
}

interface WrittenDay {
  repeat: WrittenRepeat | null;
  date: WrittenDate | null;
  clock: TitleScheduleClock;
}

interface ClockMinutesRule {
  minute: number;
  meridiem: TitleMeridiem | null;
  isOnToday: boolean;
  nowMinutes: number;
}

function findWrittenRepeat(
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

function findWrittenDate(
  title: string,
  rules: readonly WrittenDateRule[],
  todayKey: DateKey,
): WrittenDate | null {
  for (const rule of rules) {
    const word = findTitleWord(title, rule.expression);
    const dateKey = word == null ? null : rule.read(word.groups, todayKey);
    if (word != null && dateKey != null) {
      return {
        word,
        dateKey,
        isNearestWeekday: rule.isNearestWeekday === true,
        isToday: rule.isToday === true,
      };
    }
  }
  return null;
}

/** 읽은 글 바로 앞뒤에 다른 날짜나 기간이 이어지는지. 하나만 읽으면 뜻이 달라진다("12월 24일 - 26일") */
function isWordContinued(
  title: string,
  { start, end }: TitleWord,
  { before, after }: TitleWordEdges,
): boolean {
  return before.test(title.slice(0, start)) || after.test(title.slice(end));
}

function removeWord(title: string, { start, end }: TitleWord): string {
  return title.slice(0, start) + title.slice(end);
}

// 읽은 글을 뺀 나머지에서 때를 찾는다. 두 때가 함께 있으면 하나를 고를 수 없다
function findHintedMeridiem(
  rest: string,
  hour: number,
  { morning, evening }: DayPartHints,
): TitleMeridiem | null {
  const isMorning = FIRST_MORNING_HOUR <= hour && hour < NOON_HOUR && morning.test(rest);
  const isEvening = EVENING_HOURS.first <= hour && hour <= EVENING_HOURS.last && evening.test(rest);
  if (isMorning === isEvening) {
    return null;
  }
  return isMorning ? 'AM' : 'PM';
}

function findDefaultMeridiemMinutes(hour: number, minute: number): number | null {
  if (hour === UNCERTAIN_HOUR_WITHOUT_MERIDIEM) {
    return null;
  }
  const morning = (hour % NOON_HOUR) * MINUTES_PER_HOUR + minute;
  return hour <= LAST_AFTERNOON_HOUR_WITHOUT_MERIDIEM ? morning + MINUTES_PER_HALF_DAY : morning;
}

// 오전·오후를 안 쓴 시각은 오늘이면 아직 안 지난 쪽으로 읽는다. 없는 시각(25시, 60분)은 읽지 않는다
function findClockMinutes(
  hour: number,
  { minute, meridiem, isOnToday, nowMinutes }: ClockMinutesRule,
): number | null {
  if (!(0 <= hour && hour < HOURS_PER_DAY && 0 <= minute && minute < MINUTES_PER_HOUR)) {
    return null;
  }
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

interface NightTime {
  minutes: number;
  nightPart: TitleNightPart | null;
}

/** "밤 1시"처럼 저녁에 시작한 밤이 자정을 넘긴 때 */
function isNightAfterMidnight({ minutes, nightPart }: NightTime): boolean {
  return nightPart === 'NIGHT' && isNightHourAfterMidnight(Math.floor(minutes / MINUTES_PER_HOUR));
}

/** 오늘 이미 지난 시각은 앞으로 올 때로 읽고, 자정을 넘긴 밤은 쓴 날의 다음 날이다. 이미 그 밤 안이면 오늘이다 */
function findMovedDateKey(
  time: NightTime,
  { date, clock }: Pick<WrittenDay, 'date' | 'clock'>,
): DateKey | null {
  const writtenDateKey = date?.dateKey ?? clock.startDate;
  const nextDateKey = addDaysToDateKey(writtenDateKey, 1);
  const isToday = writtenDateKey === clock.todayKey;
  const isPast = isToday && time.minutes <= clock.nowMinutes;
  if (isNightAfterMidnight(time)) {
    return isToday && !isPast ? null : nextDateKey;
  }
  if (!isPast) {
    return null;
  }
  if (date == null) {
    return nextDateKey;
  }
  // "수요일 2시"를 수요일 3시에 쓰면 다음 주다
  if (date.isNearestWeekday) {
    return addDaysToDateKey(writtenDateKey, DAYS_PER_WEEK);
  }
  // 저녁에 쓰는 "오늘 새벽 2시"는 오는 새벽이다. 낮에 쓰면 이미 한 일을 적는 것이다
  const isComingDawn =
    date.isToday && time.nightPart === 'DAWN' && EVENING_START_MINUTES <= clock.nowMinutes;
  return isComingDawn ? nextDateKey : null;
}

function findWrittenTime(
  title: string,
  grammar: TitleGrammar,
  { repeat, date, clock }: WrittenDay,
): WrittenTime | null {
  const spoken = grammar.findSpokenTime(title, repeat?.word ?? date?.word ?? null);
  if (spoken == null) {
    return null;
  }
  const { word, hour, minute, nightPart, periodWord } = spoken;
  const minutes = findClockMinutes(hour, {
    minute,
    meridiem:
      spoken.meridiem ?? findHintedMeridiem(removeWord(title, word), hour, grammar.dayPartHints),
    isOnToday: repeat == null && (date?.dateKey ?? clock.startDate) === clock.todayKey,
    nowMinutes: clock.nowMinutes,
  });
  if (minutes == null) {
    return null;
  }
  if (repeat == null) {
    return {
      word,
      periodWord,
      minutes,
      movedDateKey: findMovedDateKey({ minutes, nightPart }, { date, clock }),
    };
  }
  // 요일을 옮기면 칩의 요일이 쓴 글과 달라져 읽지 않는다("매주 금요일 밤 1시"). 매일은 옮길 날이 없다
  const isDayChanged =
    isNightAfterMidnight({ minutes, nightPart }) &&
    TodoRepeatPolicy.getRepeatKind(repeat.repeat) !== 'DAILY';
  return isDayChanged ? null : { word, periodWord, minutes, movedDateKey: null };
}

// "2시간 뒤"처럼 지금부터 센 시각. 자정을 넘기면 날짜도 넘어간다
function calculateTimeAfterMinutes(
  minutesFromNow: number,
  clock: TitleScheduleClock,
): { dateKey: DateKey; minutes: number } {
  const total = clock.nowMinutes + minutesFromNow;
  return {
    dateKey: addDaysToDateKey(clock.todayKey, Math.floor(total / MINUTES_PER_DAY)),
    minutes: total % MINUTES_PER_DAY,
  };
}

function findDelayedSchedule(
  title: string,
  rules: readonly WrittenDelayRule[],
  clock: TitleScheduleClock,
): WrittenSchedule | null {
  for (const rule of rules) {
    const word = findTitleWord(title, rule.expression);
    if (word != null) {
      const { dateKey, minutes } = calculateTimeAfterMinutes(rule.read(word.groups), clock);
      return {
        repeat: null,
        date: { word, dateKey, isNearestWeekday: false, isToday: false },
        time: { word, periodWord: null, minutes, movedDateKey: null },
      };
    }
  }
  return null;
}

/** 언어와 상관없는 읽는 순서. 반복 → 날짜 → "몇 시간 뒤" → 시각 차례로 찾고 애매하면 읽지 않는다 */
export function findWrittenSchedule(
  title: string,
  clock: TitleScheduleClock,
  grammar: TitleGrammar,
): WrittenSchedule | null {
  const repeat = findWrittenRepeat(title, grammar.repeatRules);
  const rest = repeat == null ? title : removeWord(title, repeat.word);
  if (grammar.isLeftAsWritten(rest)) {
    return null;
  }
  const date = repeat == null ? findWrittenDate(title, grammar.dateRules, clock.todayKey) : null;
  if (date != null && isWordContinued(title, date.word, grammar.neighborDates)) {
    return null;
  }
  if (date == null && repeat == null) {
    const delayed = findDelayedSchedule(title, grammar.delayRules, clock);
    if (delayed != null) {
      return delayed;
    }
  }
  const time = findWrittenTime(title, grammar, { repeat, date, clock });
  if (time != null && isWordContinued(title, time.word, grammar.timeRange)) {
    return null;
  }
  if (repeat == null && date == null && grammar.isDateLeftUnread(title)) {
    return null;
  }
  return { repeat, date, time };
}

function hideWord(title: string, { start, end, text }: TitleWord): string {
  return title.slice(0, start) + createMaskedText(text) + title.slice(end);
}

interface ScheduleWords {
  day: TitleWord | null;
  time: TitleWord | null;
}

function findScheduleWords(
  title: string,
  clock: TitleScheduleClock,
  grammar: TitleGrammar,
): ScheduleWords {
  const day =
    findWrittenRepeat(title, grammar.repeatRules)?.word ??
    findWrittenDate(title, grammar.dateRules, clock.todayKey)?.word ??
    null;
  return { day, time: grammar.findSpokenTime(title, day)?.word ?? null };
}

/** 일정으로 읽는 글을 가린 나머지. "매주 월요일, 수요일"의 쉼표처럼 일정 안의 말을 할 일 사이의 말로 세지 않게 한다 */
export function hideScheduleWords(
  title: string,
  clock: TitleScheduleClock,
  grammar: TitleGrammar,
): string {
  const { day, time } = findScheduleWords(title, clock, grammar);
  const withoutDay = day == null ? title : hideWord(title, day);
  return time == null ? withoutDay : hideWord(withoutDay, time);
}

/** 떨어뜨려 쓴 날짜나 시각이 둘인지("내일 치과 모레 미용실"). 나란히 쓴 둘과 기간("월요일부터 수요일까지")은 일정 하나다 */
export function hasSeparateSchedules(
  title: string,
  clock: TitleScheduleClock,
  grammar: TitleGrammar,
): boolean {
  const first = findScheduleWords(title, clock, grammar);
  const next = findScheduleWords(hideScheduleWords(title, clock, grammar), clock, grammar);
  const isSeparate = (word: TitleWord | null, other: TitleWord | null) =>
    word != null &&
    other != null &&
    !isNextToWord(title, word, other) &&
    !grammar.spanJoin.test(getTextBetweenWords(title, word, other));
  return isSeparate(first.day, next.day) || isSeparate(first.time, next.time);
}

function hasUnreadWord(title: string, written: WrittenSchedule, grammar: TitleGrammar): boolean {
  const dayWord = written.repeat?.word ?? written.date?.word ?? null;
  if (dayWord == null && findTitleWord(title, grammar.vagueDay) != null) {
    return true;
  }
  return written.time == null && grammar.findSpokenTime(title, dayWord) != null;
}

/**
 * 언제인지 썼는데 규칙이 날짜나 시각으로 옮기지 못한 글인지("금요일까지", "다음 주에", "내일 6시").
 * 읽은 값이 없는 글과 다르다. 그대로 저장하면 오늘 할 일로 잘못 적힌다
 */
export function hasUnreadDate(
  title: string,
  clock: TitleScheduleClock,
  grammar: TitleGrammar,
): boolean {
  const written = findWrittenSchedule(title, clock, grammar);
  if (written != null) {
    return hasUnreadWord(title, written, grammar);
  }
  const span = findTitleWord(title, grammar.timeSpan);
  if (span == null) {
    return true;
  }
  // "3시부터 5시까지 회의"는 제목으로 충분하지만, 날짜까지 쓴 "내일 3시부터 5시까지"는 내일로 옮겨야 한다
  const rest = removeWord(title, span);
  const writtenRest = findWrittenSchedule(rest, clock, grammar);
  return (
    writtenRest == null ||
    writtenRest.repeat != null ||
    writtenRest.date != null ||
    hasUnreadWord(rest, writtenRest, grammar)
  );
}
