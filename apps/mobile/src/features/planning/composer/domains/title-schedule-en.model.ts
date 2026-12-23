import {
  type DayOfWeek,
  TODO_REPEAT_MONTH_DAY_MAX,
  WEEKDAYS,
  WEEKEND_DAYS,
} from '@aido/api/vocabulary';
import { DAYS_PER_WEEK, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey, getMonthEndDateKey } from '@src/shared/date/date-key';

import {
  calculateTimeAfterMinutes,
  calculateWeekdayDateKey,
  createDailyRepeat,
  createMonthlyRepeat,
  createWeeklyRepeat,
  findDateKey,
  findMonthDayDateKey,
  findTitleWord,
  findWrittenClockTime,
  findWrittenDate,
  findWrittenRepeat,
  isClockNotation,
  isTwentyFourHourText,
  isWordContinued,
  type TitleMeridiem,
  type TitleScheduleClock,
  type TitleWord,
  type WrittenDateRule,
  type WrittenRepeatRule,
  type WrittenSchedule,
  type WrittenTime,
  withUpcomingWeekday,
} from './title-schedule-grammar.model';

interface SpokenTime {
  hour: number;
  minute: number;
  /** "in the afternoon"·"pm"처럼 시각 바로 뒤에 쓴 말 */
  dayPart: string | undefined;
  isTwentyFourHour?: boolean;
}

interface ClockRule {
  expression: RegExp;
  /** "3:16"처럼 숫자만 쓴 글. 구절이나 비율일 수 있어 시각인지 더 본다 */
  isBareDigits?: true;
  read: (groups: TitleWord['groups']) => SpokenTime | null;
}

const WEEKDAY_BY_PREFIX = new Map<string, DayOfWeek>([
  ['mon', 'MON'],
  ['tue', 'TUE'],
  ['wed', 'WED'],
  ['thu', 'THU'],
  ['fri', 'FRI'],
  ['sat', 'SAT'],
  ['sun', 'SUN'],
]);
const MONTH_BY_PREFIX = new Map<string, number>([
  ['jan', 1],
  ['feb', 2],
  ['mar', 3],
  ['apr', 4],
  ['may', 5],
  ['jun', 6],
  ['jul', 7],
  ['aug', 8],
  ['sep', 9],
  ['oct', 10],
  ['nov', 11],
  ['dec', 12],
]);
const NUMBER_BY_WORD = new Map<string, number>([
  ['a', 1],
  ['an', 1],
  ['one', 1],
  ['two', 2],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
  ['seven', 7],
  ['eight', 8],
  ['nine', 9],
  ['ten', 10],
  ['eleven', 11],
  ['twelve', 12],
]);
const NAME_PREFIX_LENGTH = 3;
const FORTNIGHT_DAYS = 14;
const HALF_HOUR_MINUTES = 30;
const QUARTER_HOUR_MINUTES = 15;
const NOON_HOUR = 12;

// 줄임말만으로는 낱말과 헷갈린다("sat", "sun", "wed"). on·next·every 뒤에서만 줄임말을 읽는다
const FULL_WEEKDAY = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const WEEKDAY =
  'mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const COUNT = `${[...NUMBER_BY_WORD.keys()].join('|')}|\\d{1,3}`;
const HOUR_WORD = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const ORDINAL = '(?:st|nd|rd|th)';
const DAY_PART = '(?:\\s(?:morning|afternoon|evening|night))?';
const TIME_PART = 'in\\sthe\\s(?:morning|afternoon|evening)|at\\snight|[ap]\\.?m\\.?';
const TIME_DAY_PART = `(?:\\s(${TIME_PART}))?`;

// 기간("by Friday", "this week")과 읽지 못한 반복("every 2 weeks")은 날짜 하나로 옮길 수 없어 제목을 그대로 둔다
const LEFT_AS_WRITTEN = new RegExp(
  [
    `\\b(?:by|until|till|through|thru)\\s+(?:the\\s+)?(?:end|eod|tomorrow|tmrw|today|tonight|next|this|year|month|week|\\d|(?:${WEEKDAY})\\b|(?:${MONTH})\\b)`,
    '\\b(?:this|next)\\s+week(?:end)?\\b',
    `\\b(?:every|each)\\s+(?:other\\s+)?(?:day|week|month|year|morning|evening|night|weekday|weekend|\\d|(?:${WEEKDAY})\\b)`,
    '\\b(?:daily|weekly|monthly|yearly|annually|biweekly|fortnightly)\\b',
  ].join('|'),
  'iu',
);

// 규칙이 읽지 못한 날짜. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다("Tue 3pm dentist")
const UNREAD_DATE = new RegExp(
  [
    `\\b(?:mon|tues?|thu(?:rs?)?|fri|${FULL_WEEKDAY})\\b`,
    '\\b(?:the\\s)?\\d{1,2}(?:st|nd|rd|th)\\b',
    `\\b(?:${MONTH})\\.?\\s\\d`,
    `\\b\\d{1,2}\\s(?:${MONTH})\\b`,
    '(?:^|\\s)\\d{1,4}[/-]\\d{1,2}(?:[/-]\\d{1,4})?(?=[\\s,.]|$)',
    '\\b(?:next|last)\\s(?:month|year|week)\\b',
    '\\b(?:weekend|yesterday)\\b',
  ].join('|'),
  'iu',
);
// "sat"·"sun"·"wed"는 낱말이기도 해 대문자로 시작할 때만 요일로 본다
const UNREAD_SHORT_WEEKDAY = /\b(?:Sat|Sun|Wed)\b/u;
const DAY_WORD = `today|tonight|tomorrow|tmrw|(?:${WEEKDAY})\\b|(?:${MONTH})\\.?\\s\\d{1,2}`;
// 읽은 날짜에 다른 날짜가 이어지거나 기간이면 하나만 골라 읽을 수 없다
const NEIGHBOR_DATES = {
  before: new RegExp(`\\b(?:(?:${DAY_WORD})\\s*(?:-|–|,|&|to|or|and)?|from)\\s*$`, 'iu'),
  after: new RegExp(
    `^\\s*(?:-|–|,|&|to|through|or|and)?\\s*(?:${DAY_WORD})|^\\s*(?:-|–|to)\\s*\\d{1,2}(?![\\d:]|\\s?[ap]\\.?m)`,
    'iu',
  ),
};
const TIME_RANGE = { before: /\d\s*(?:-|–|to)\s*$/iu, after: /^\s*(?:-|–|to)\s*\d/iu };

// 뒤에 이름이 이어지면 요일이나 시각이 아니라 이름이다("Monday meeting", "at 10 Downing Street")
const NOT_A_NAME =
  '(?=\\s*(?:$|[,.!?]|(?:at|with|for|on|in|and|noon|to|this|next|every|today|tonight|tomorrow|tmrw)\\b|\\d))';
const TIMED = '(?=.*(?:\\d\\s?[ap]\\.?m\\b|\\bat\\s\\d|\\d:\\d{2}))';
const NAMED_DAY =
  '(?<!\\b(?:black|good|cyber|ash|easter|palm|super|taco|for|of|about|the|last|past|re:?)\\s)';

function word(pattern: string): RegExp {
  return new RegExp(`(^|\\s)(${pattern})(?=[\\s,.!?]|$)`, 'iu');
}

function toNumber(text: string | undefined): number {
  const lowered = (text ?? '').toLowerCase();
  return NUMBER_BY_WORD.get(lowered) ?? Number.parseInt(lowered, 10);
}

function findWeekday(name: string | undefined): DayOfWeek | null {
  return WEEKDAY_BY_PREFIX.get((name ?? '').slice(0, NAME_PREFIX_LENGTH).toLowerCase()) ?? null;
}

function findMonth(name: string | undefined): number | null {
  return MONTH_BY_PREFIX.get((name ?? '').slice(0, NAME_PREFIX_LENGTH).toLowerCase()) ?? null;
}

function toWeekdays(names: string): DayOfWeek[] {
  return (names.match(new RegExp(WEEKDAY, 'giu')) ?? []).flatMap((name) => {
    const weekday = findWeekday(name);
    return weekday == null ? [] : [weekday];
  });
}

function findWeekdayDateKey(
  name: string | undefined,
  todayKey: DateKey,
  weeksAhead: number | null,
): DateKey | null {
  const weekday = findWeekday(name);
  return weekday == null ? null : calculateWeekdayDateKey(todayKey, weekday, weeksAhead);
}

function findNamedMonthDateKey(
  monthName: string | undefined,
  day: string | undefined,
  todayKey: DateKey,
): DateKey | null {
  const month = findMonth(monthName);
  return month == null ? null : findMonthDayDateKey(todayKey, month, Number(day));
}

function getUnitDays(unit: string | undefined): number {
  const lowered = (unit ?? '').toLowerCase();
  if (lowered.startsWith('day')) {
    return 1;
  }
  return lowered.startsWith('week') ? DAYS_PER_WEEK : FORTNIGHT_DAYS;
}

function findMonthlyRepeat(day: string | undefined) {
  const monthDay = Number(day);
  return 1 <= monthDay && monthDay <= TODO_REPEAT_MONTH_DAY_MAX
    ? createMonthlyRepeat(monthDay)
    : null;
}

const REPEAT_RULES: readonly WrittenRepeatRule[] = [
  {
    expression: word(
      `(?:every|each)\\sday|(?<!the\\s)(?:everyday|daily)(?:${NOT_A_NAME}|${TIMED})`,
    ),
    read: () => createDailyRepeat(),
  },
  {
    expression: word('(?:every|each)\\s(weekday|weekend)s?|on\\s(weekday|weekend)s'),
    read: ([every, on]) =>
      createWeeklyRepeat((every ?? on)?.toLowerCase() === 'weekday' ? WEEKDAYS : WEEKEND_DAYS, 1),
  },
  {
    expression: word(
      `every\\s(other\\s)?((?:${WEEKDAY})(?:(?:\\s?,\\s?|\\s(?:and|&)\\s|\\s)(?:${WEEKDAY}))*)`,
    ),
    read: ([other, names = '']) => createWeeklyRepeat(toWeekdays(names), other == null ? 1 : 2),
  },
  {
    expression: word(`on\\s(${FULL_WEEKDAY})s|(${FULL_WEEKDAY})s${NOT_A_NAME}`),
    read: ([afterOn, name = '']) => createWeeklyRepeat(toWeekdays(afterOn ?? name), 1),
  },
  {
    expression: word(`(?:every\\smonth|monthly)\\son\\sthe\\s(\\d{1,2})${ORDINAL}?`),
    read: ([day]) => findMonthlyRepeat(day),
  },
  {
    expression: word(`(?:on\\s)?(?:the\\s)?(\\d{1,2})${ORDINAL}\\sof\\s(?:every|each)\\smonth`),
    read: ([day]) => findMonthlyRepeat(day),
  },
];

const DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(?:the\\s)?day\\safter\\s(?:tomorrow|tmrw|tmr)${DAY_PART}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 2),
  },
  {
    expression: word(`(?:first\\sthing\\s)?(?:tomorrow|tmrw|tmr)${DAY_PART}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 1),
  },
  {
    expression: word(`in\\s(${COUNT})\\s(days?|weeks?|fortnights?)`),
    read: ([count, unit], todayKey) =>
      addDaysToDateKey(todayKey, toNumber(count) * getUnitDays(unit)),
  },
  {
    expression: word(`(${COUNT})\\s(days?|weeks?)\\sfrom\\s(?:today|now)`),
    read: ([count, unit], todayKey) =>
      addDaysToDateKey(todayKey, toNumber(count) * getUnitDays(unit)),
  },
  {
    expression: word('today|tonight|this\\s(?:morning|afternoon|evening)'),
    read: (_, todayKey) => todayKey,
  },
  {
    expression: word(`(?:on\\s)?(${WEEKDAY})\\safter\\snext`),
    read: ([name], todayKey) => findWeekdayDateKey(name, todayKey, 2),
  },
  {
    expression: word(`(?:on\\s)?next\\s(${WEEKDAY})${DAY_PART}`),
    read: ([name], todayKey) => findWeekdayDateKey(name, todayKey, 1),
  },
  {
    expression: word(`(?:on\\s)?this\\s(?:coming\\s)?(${WEEKDAY})${DAY_PART}`),
    read: ([name], todayKey) => findWeekdayDateKey(name, todayKey, null),
  },
  {
    expression: word(`on\\s(${WEEKDAY})${DAY_PART}`),
    isNearestWeekday: true,
    read: ([name], todayKey) => findWeekdayDateKey(name, todayKey, null),
  },
  {
    expression: word(`${NAMED_DAY}(${FULL_WEEKDAY})${DAY_PART}(?:${NOT_A_NAME}|${TIMED})`),
    isNearestWeekday: true,
    read: ([name], todayKey) => findWeekdayDateKey(name, todayKey, null),
  },
  {
    expression: word(`(?:on\\s)?(${MONTH})\\.?\\s(\\d{1,2})${ORDINAL}?,?\\s(20\\d{2})`),
    read: ([monthName, day, year], todayKey) => {
      const month = findMonth(monthName);
      const dateKey = month == null ? null : findDateKey(Number(year), month, Number(day));
      return dateKey != null && todayKey <= dateKey ? dateKey : null;
    },
  },
  {
    expression: word(`(?:on\\s)?(${MONTH})\\.?\\s(\\d{1,2})${ORDINAL}?(?!,?\\s20\\d{2})`),
    read: ([month, day], todayKey) => findNamedMonthDateKey(month, day, todayKey),
  },
  {
    expression: word(`(?:on\\s)?(?:the\\s)?(\\d{1,2})${ORDINAL}?\\sof\\s(${MONTH})`),
    read: ([day, month], todayKey) => findNamedMonthDateKey(month, day, todayKey),
  },
  {
    expression: word('(?:at\\s|on\\s)?(?:the\\s)?end\\sof\\s(?:the|this)\\smonth'),
    read: (_, todayKey) => getMonthEndDateKey(todayKey),
  },
];

const CLOCK_RULES: readonly ClockRule[] = [
  {
    expression: word(
      `(?:at\\s)?(half|quarter)\\s(past|to)\\s(${HOUR_WORD}|\\d{1,2})${TIME_DAY_PART}`,
    ),
    read: ([fraction = '', direction = '', hourText, dayPart]) => {
      const hour = toNumber(hourText);
      const minutes = fraction.toLowerCase() === 'half' ? HALF_HOUR_MINUTES : QUARTER_HOUR_MINUTES;
      if (direction.toLowerCase() === 'past') {
        return { hour, minute: minutes, dayPart };
      }
      // "half to nine"이라고는 쓰지 않는다
      return minutes === HALF_HOUR_MINUTES
        ? null
        : {
            hour: hour === 1 ? NOON_HOUR : hour - 1,
            minute: MINUTES_PER_HOUR - minutes,
            dayPart,
          };
    },
  },
  {
    expression: word('(?:at\\s)?(?<!high\\s)(?:noon|midday)'),
    read: () => ({ hour: NOON_HOUR, minute: 0, dayPart: undefined }),
  },
  {
    expression: word('(?:at\\s)?(\\d{1,2})(?::(\\d{2}))?\\s?([ap]\\.?m\\.?)(?!\\sclub)'),
    read: ([hour, minute, dayPart]) => toDigitalTime(hour, minute, dayPart),
  },
  {
    expression: word(`at\\s(\\d{1,2})(?::(\\d{2})|\\so'?clock)${TIME_DAY_PART}`),
    read: ([hour, minute, dayPart]) => toDigitalTime(hour, minute, dayPart),
  },
  {
    expression: word(`at\\s(\\d{1,2})(?:\\s(${TIME_PART})|${NOT_A_NAME})`),
    read: ([hour, dayPart]) => toDigitalTime(hour, undefined, dayPart),
  },
  {
    expression: word('(\\d{1,2}):(\\d{2})'),
    isBareDigits: true,
    read: ([hour, minute]) => toDigitalTime(hour, minute),
  },
];

const TIME_AFTER_NOW = word('in\\s(\\d{1,3}|an?|half\\san)\\s(minutes?|mins?|hours?|hrs?)');

function findMeridiem(dayPart: string | undefined): TitleMeridiem | null {
  const lowered = (dayPart ?? '').toLowerCase();
  if (lowered.includes('morning') || /^a\.?m/u.test(lowered)) {
    return 'AM';
  }
  return /afternoon|evening|night|^p\.?m/u.test(lowered) ? 'PM' : null;
}

function toDigitalTime(hourText = '', minuteText = '0', dayPart?: string): SpokenTime {
  return {
    hour: Number(hourText),
    minute: Number(minuteText),
    dayPart,
    isTwentyFourHour: isTwentyFourHourText(hourText),
  };
}

function findSpokenTime(
  title: string,
  dayWord: TitleWord | null,
): { word: TitleWord; time: SpokenTime } | null {
  for (const rule of CLOCK_RULES) {
    const found = findTitleWord(title, rule.expression);
    const time = found == null ? null : rule.read(found.groups);
    if (found == null || time == null) {
      continue;
    }
    const [hourText = '', minuteText = ''] = found.groups;
    if (
      rule.isBareDigits !== true ||
      isClockNotation(title, found, { hourText, minuteText, dayWord })
    ) {
      return { word: found, time };
    }
  }
  return null;
}

function findClockTime(
  title: string,
  { repeat, date }: Pick<WrittenSchedule, 'repeat' | 'date'>,
  clock: TitleScheduleClock,
): WrittenTime | null {
  const spoken = findSpokenTime(title, repeat?.word ?? date?.word ?? null);
  if (spoken == null) {
    return null;
  }
  // "tomorrow morning"·"tonight"처럼 날짜에 붙은 말도 오전·오후를 알려 준다
  const dayPart = spoken.time.dayPart ?? date?.word.text;
  // "tonight at 12"는 오늘 밤인지 자정인지 갈려 읽지 않는다
  if (spoken.time.hour === NOON_HOUR && /night/iu.test(dayPart ?? '')) {
    return null;
  }
  const time = findWrittenClockTime(spoken.time.hour, {
    minute: spoken.time.minute,
    meridiem: findMeridiem(dayPart) ?? (spoken.time.isTwentyFourHour === true ? 'AM' : null),
    writtenDateKey: date?.dateKey ?? null,
    isRepeating: repeat != null,
    clock,
  });
  return time == null ? null : { word: spoken.word, ...time };
}

function findMinutesAfterNow(amount: string | undefined, unit: string | undefined): number {
  const unitMinutes = (unit ?? '').toLowerCase().startsWith('h') ? MINUTES_PER_HOUR : 1;
  const lowered = (amount ?? '').toLowerCase();
  if (lowered.startsWith('half')) {
    return unitMinutes / 2;
  }
  return toNumber(lowered) * unitMinutes;
}

/** 영어 제목에서 날짜·시각·반복을 읽는다. 애매하면 읽지 않는다 */
export function findEnglishWrittenSchedule(
  title: string,
  clock: TitleScheduleClock,
): WrittenSchedule | null {
  const repeat = findWrittenRepeat(title, REPEAT_RULES);
  const rest =
    repeat == null ? title : title.slice(0, repeat.word.start) + title.slice(repeat.word.end);
  if (LEFT_AS_WRITTEN.test(rest)) {
    return null;
  }
  const date = repeat == null ? findWrittenDate(title, DATE_RULES, clock.todayKey) : null;
  if (date != null && isWordContinued(title, date.word, NEIGHBOR_DATES)) {
    return null;
  }
  const afterNow = date == null && repeat == null ? findTitleWord(title, TIME_AFTER_NOW) : null;
  if (afterNow != null) {
    const [amount, unit] = afterNow.groups;
    const { dateKey, minutes } = calculateTimeAfterMinutes(
      findMinutesAfterNow(amount, unit),
      clock,
    );
    return {
      repeat: null,
      date: { word: afterNow, dateKey, isNearestWeekday: false },
      time: { word: afterNow, minutes, isNextDay: false },
    };
  }
  const time = findClockTime(title, { repeat, date }, clock);
  if (time != null && isWordContinued(title, time.word, TIME_RANGE)) {
    return null;
  }
  const isDateLeftUnread =
    repeat == null && date == null && (UNREAD_DATE.test(title) || UNREAD_SHORT_WEEKDAY.test(title));
  return isDateLeftUnread ? null : { repeat, date: withUpcomingWeekday(date, time, clock), time };
}
