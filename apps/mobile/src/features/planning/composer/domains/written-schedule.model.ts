import type { TodoRepeat } from '@src/features/planning/todo/domains/todo-repeat.model';
import { DAYS_PER_WEEK, HOURS_PER_DAY, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';

import {
  type DayPartHints,
  findTitleWord,
  type TitleGrammar,
  type TitleMeridiem,
  type TitleWord,
  type TitleWordEdges,
  type WrittenDateRule,
  type WrittenDelayRule,
  type WrittenRepeatRule,
} from './title-schedule-grammar.model';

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
}

interface WrittenTime {
  word: TitleWord;
  minutes: number;
  /** 날짜를 안 썼고 오늘은 이미 지난 시각이라 내일로 읽는다 */
  isNextDay: boolean;
}

export interface WrittenSchedule {
  repeat: WrittenRepeat | null;
  date: WrittenDate | null;
  time: WrittenTime | null;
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
      return { word, dateKey, isNearestWeekday: rule.isNearestWeekday === true };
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

/** 오늘과 같은 요일을 쓰고 시각이 이미 지났으면 다음 주다("수요일 2시"를 수요일 3시에 쓰면) */
function withUpcomingWeekday(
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
function findWrittenClockTime(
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
        date: { word, dateKey, isNearestWeekday: false },
        time: { word, minutes, isNextDay: false },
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
  const rest =
    repeat == null ? title : title.slice(0, repeat.word.start) + title.slice(repeat.word.end);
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
  const spoken = grammar.findSpokenTime(title, repeat?.word ?? date?.word ?? null);
  const clockTime =
    spoken == null
      ? null
      : findWrittenClockTime(spoken.hour, {
          minute: spoken.minute,
          meridiem:
            spoken.meridiem ??
            findHintedMeridiem(
              title.slice(0, spoken.word.start) + title.slice(spoken.word.end),
              spoken.hour,
              grammar.dayPartHints,
            ),
          writtenDateKey: date?.dateKey ?? null,
          isRepeating: repeat != null,
          clock,
        });
  const time = spoken == null || clockTime == null ? null : { word: spoken.word, ...clockTime };
  if (time != null && isWordContinued(title, time.word, grammar.timeRange)) {
    return null;
  }
  if (repeat == null && date == null && grammar.isDateLeftUnread(title)) {
    return null;
  }
  return { repeat, date: withUpcomingWeekday(date, time, clock), time };
}
