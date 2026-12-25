import {
  type DayOfWeek,
  TODO_REPEAT_MONTH_DAY_MAX,
  WEEKDAYS,
  WEEKEND_DAYS,
} from '@aido/api/vocabulary';
import { DAYS_PER_WEEK, MINUTES_PER_HOUR, MONTHS_PER_YEAR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  type DateKey,
  getMonthEndDateKey,
} from '@src/shared/date/date-key';

import {
  calculateDateKeyInWeek,
  calculateNearestWeekdayDateKey,
  createDailyRepeat,
  createFullDateRule,
  createWeeklyRepeat,
  findDateKeyOnWeekday,
  findMonthDayDateKey,
  findMonthlyRepeat,
  findNearestMonthlyDateKey,
  findTimeMeridiem,
  findTitleWord,
  findUpcomingDateKey,
  isClockNotation,
  isTwentyFourHourText,
  type SpokenTime,
  type TextBeforeUnfinishedWord,
  type TitleGrammar,
  type TitleMeridiem,
  type TitleNightPart,
  type TitleWord,
  type WrittenDateRule,
  type WrittenDelayRule,
  type WrittenRepeatRule,
} from './title-schedule-grammar.model';

interface ClockReading {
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
  read: (groups: TitleWord['groups']) => ClockReading | null;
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
// "tonight at 1"은 자정을 넘긴 새벽이지만 "tonight at 5"는 저녁 약속이다
const LAST_NIGHT_HOUR_AFTER_MIDNIGHT = 4;
// "today at 2 in the morning"은 새벽이고 "8 in the morning"은 아침이다
const LAST_DAWN_HOUR = 5;

// 줄임말만으로는 낱말과 헷갈린다("sat", "sun", "wed"). on·next·every 뒤에서만 줄임말을 읽는다
const FULL_WEEKDAY = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const WEEKDAY =
  'mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const COUNT = `${[...NUMBER_BY_WORD.keys()].join('|')}|\\d{1,3}`;
const HOUR_WORD = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const ORDINAL = '(?:st|nd|rd|th)';
const TOMORROW = 'tomorrow|tmrw|tmr|tmw';
const DAY_PART = '(?:\\s(?:morning|afternoon|evening|night))?';
const TIME_PART = 'in\\sthe\\s(?:morning|afternoon|evening)|at\\snight|[ap]\\.?m\\.?';
const TIME_DAY_PART = `(?:\\s(${TIME_PART}))?`;
const NIGHT = /\b(?:night|tonight)/iu;
const AT = '(?:(?:at|from|around|about|@)\\s|@)?';
// "Fri 3pm"처럼 바로 뒤에 시각이 오는 자리
const TIME_AHEAD = `(?=,?\\s${AT}(?:\\d{1,2}(?::\\d{2})?\\s?[ap]\\.?m\\b|\\d{1,2}:\\d{2}|noon\\b|at\\s\\d))`;

// 기간("by Friday", "this week")과 읽지 못한 반복("every 2 weeks")은 날짜 하나로 옮길 수 없어 제목을 그대로 둔다
const LEFT_AS_WRITTEN = new RegExp(
  [
    `\\b(?:by|until|till|through|thru)\\s+(?:the\\s+)?(?:end|eod|noon|${TOMORROW}|today|tonight|next|this|year|month|week|\\d|(?:${WEEKDAY})\\b|(?:${MONTH})\\b)`,
    '\\b(?:this|next)\\s+week(?:end)?\\b',
    `\\b(?:every|each)\\s+(?:other\\s+)?(?:few|couple|day|week|month|year|morning|afternoon|evening|night|weekday|weekend|\\d|(?:${WEEKDAY})\\b)`,
    '\\b(?:daily|weekly|monthly|yearly|annually|biweekly|fortnightly)\\b',
  ].join('|'),
  'iu',
);

// 규칙이 읽지 못한 날짜. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다("1/2 3pm call")
const UNREAD_DATE = new RegExp(
  [
    `\\b(?:mon|tues?|thu(?:rs?)?|fri|${FULL_WEEKDAY}|mwf)\\b`,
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
const DAY_WORD = `today|tonight|${TOMORROW}|(?:${WEEKDAY})\\b|(?:${MONTH})\\.?\\s\\d{1,2}|\\d{1,2}/\\d{1,2}`;
// 읽은 날짜에 다른 날짜가 이어지거나 기간이면 하나만 골라 읽을 수 없다
const NEIGHBOR_DATES = {
  before: new RegExp(
    `\\b(?:(?:${DAY_WORD})\\s*(?:-|–|,|/|&|to|or|and)?|from|(?:next|last)\\s(?:week|month)|(?:first|second|third|last)|\\d{1,2}(?:st|nd|rd|th))\\s*$`,
    'iu',
  ),
  after: new RegExp(
    `^\\s*(?:-|–|,|/|&|to|through|or|and)?\\s*(?:${DAY_WORD})|^\\s*(?:-|–|to)\\s*\\d{1,2}(?![\\d:]|\\s?[ap]\\.?m)`,
    'iu',
  ),
};
const TIME_RANGE = {
  before: /\d\s*(?:-|–|to)\s*$/iu,
  after: new RegExp(`^\\s*(?:-|–|to|until|till)\\s*(?:\\d|noon|${WEEKDAY})`, 'iu'),
};
const CLOCK_HOUR = '\\d{1,2}(?::\\d{2})?(?:\\s?[ap]\\.?m\\.?)?';
const TIME_SPAN = new RegExp(
  `(^|\\s)((?:from\\s)?${CLOCK_HOUR}\\s?(?:-|–|to|until|till)\\s?${CLOCK_HOUR}|between\\s${CLOCK_HOUR}\\sand\\s${CLOCK_HOUR})(?=[\\s,.!?]|$)`,
  'iu',
);
const HOLIDAY =
  "christmas|thanksgiving|halloween|easter|new\\syear(?:[’']?s)?|valentine[’']?s|(?:mother|father)[’']?s\\sday|(?:labor|memorial|independence)\\sday";
// 이름으로도 쓰는 말이라 때를 나타내는 전치사가 붙었을 때만 본다("buy Christmas gifts"는 언제인지 쓴 글이 아니다)
const VAGUE_DAY = new RegExp(
  `(^|\\s)((?:this|next|last)\\s(?:week(?:end)?|month|year|spring|summer|fall|autumn|winter)|(?:in|by|before|until|early|late|mid)\\s(?:${MONTH})|(?:on|at|by|before|after|for|until)\\s(?:${HOLIDAY})(?:\\s(?:eve|day))?|(?:on|over)\\sthe\\sweekend)(?=[\\s,.!?]|$)`,
  'iu',
);

const CONNECTORS =
  `at with for on in and from around noon to this next every today tonight ${TOMORROW.replaceAll('|', ' ')}`.split(
    ' ',
  );
// 뒤에 이름이 이어지면 요일이나 시각이 아니라 이름이다("Monday meeting", "at 10 Downing Street")
const NOT_A_NAME = `(?=\\s*(?:$|[,.!?@]|(?:${CONNECTORS.join('|')})\\b|\\d))`;
const TIMED = '(?=.*(?:\\d\\s?[ap]\\.?m\\b|\\bat\\s\\d|\\d:\\d{2}))';
// "24/7"과 인치 규격("5/16")은 날짜가 아니다
const NOT_A_FRACTION = `(?!24/7\\b|\\d{1,2}/16\\b(?!${TIME_AHEAD}))`;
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

function findDateKeyInWeek(
  name: string | undefined,
  { todayKey, weeksAhead }: { todayKey: DateKey; weeksAhead: number },
): DateKey | null {
  const weekday = findWeekday(name);
  return weekday == null ? null : calculateDateKeyInWeek(todayKey, { weekday, weeksAhead });
}

function findNearestWeekdayDateKey(name: string | undefined, todayKey: DateKey): DateKey | null {
  const weekday = findWeekday(name);
  return weekday == null ? null : calculateNearestWeekdayDateKey(todayKey, weekday);
}

interface NamedMonthDate {
  weekday: string | undefined;
  month: string | undefined;
  day: string | undefined;
  year: string | undefined;
}

function findNamedMonthDateKey(written: NamedMonthDate, todayKey: DateKey): DateKey | null {
  const month = findMonth(written.month);
  if (month == null) {
    return null;
  }
  const day = Number(written.day);
  const dateKey =
    written.year == null
      ? findMonthDayDateKey(todayKey, { month, day })
      : findUpcomingDateKey(todayKey, { year: Number(written.year), month, day });
  return findDateKeyOnWeekday(dateKey, findWeekday(written.weekday));
}

// 나라마다 월·일 차례가 달라 한쪽이 달일 수 없는 수일 때만 읽는다("12/25"·"25/12")
function findCertainSlashDateKey(first: number, second: number, todayKey: DateKey): DateKey | null {
  if (first <= MONTHS_PER_YEAR && MONTHS_PER_YEAR < second) {
    return findMonthDayDateKey(todayKey, { month: first, day: second });
  }
  return second <= MONTHS_PER_YEAR && MONTHS_PER_YEAR < first
    ? findMonthDayDateKey(todayKey, { month: second, day: first })
    : null;
}

function getUnitDays(unit: string | undefined): number {
  const lowered = (unit ?? '').toLowerCase();
  if (lowered.startsWith('day')) {
    return 1;
  }
  return lowered.startsWith('week') ? DAYS_PER_WEEK : FORTNIGHT_DAYS;
}

const REPEAT_RULES: readonly WrittenRepeatRule[] = [
  {
    expression: word(
      `(?:every|each)\\sday|(?<!the\\s)(?:everyday|daily)(?:${NOT_A_NAME}|${TIMED})`,
    ),
    read: () => createDailyRepeat(),
  },
  {
    expression: word('(?:every|each)\\s(?:morning|afternoon|evening|night)'),
    read: () => createDailyRepeat(),
  },
  {
    expression: word(
      `(?:every|each)\\s(weekday|weekend)s?|on\\s(weekday|weekend)s|(weekday|weekend)s(?:${NOT_A_NAME}|${TIMED})`,
    ),
    read: ([every, on, bare]) =>
      createWeeklyRepeat(
        (every ?? on ?? bare)?.toLowerCase() === 'weekday' ? WEEKDAYS : WEEKEND_DAYS,
        1,
      ),
  },
  {
    expression: word(
      `every\\s(other\\s)?((?:${WEEKDAY})(?:(?:\\s?[,/]\\s?|\\s(?:and|&)\\s|\\s)(?:${WEEKDAY}))*)`,
    ),
    read: ([other, names = '']) => createWeeklyRepeat(toWeekdays(names), other == null ? 1 : 2),
  },
  {
    expression: word(`on\\s(${FULL_WEEKDAY})s|(${FULL_WEEKDAY})s${NOT_A_NAME}`),
    read: ([afterOn, name = '']) => createWeeklyRepeat(toWeekdays(afterOn ?? name), 1),
  },
  {
    expression: word(`(?:every\\smonth|monthly)\\son\\sthe\\s(\\d{1,2})${ORDINAL}?`),
    read: ([day]) => findMonthlyRepeat(Number(day)),
  },
  {
    expression: word(`(?:on\\s)?(?:the\\s)?(\\d{1,2})${ORDINAL}\\sof\\s(?:every|each)\\smonth`),
    read: ([day]) => findMonthlyRepeat(Number(day)),
  },
  {
    expression: word(`every\\s(\\d{1,2})${ORDINAL}(?:\\sof\\sthe\\smonth)?`),
    read: ([day]) => findMonthlyRepeat(Number(day)),
  },
  {
    // 없는 날은 그 달 말일이라 31일 반복이 곧 말일 반복이다
    expression: word('(?:on\\s)?the\\slast\\sday\\sof\\s(?:every|each)\\smonth'),
    read: () => findMonthlyRepeat(TODO_REPEAT_MONTH_DAY_MAX),
  },
];

const RELATIVE_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(?:the\\s)?day\\safter\\s(?:${TOMORROW})${DAY_PART}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 2),
  },
  {
    expression: word(`(?:first\\sthing\\s)?(?:${TOMORROW})${DAY_PART}`),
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
    expression: word(`in\\s(${COUNT})\\smonths?`),
    read: ([count], todayKey) => addMonthsToDateKey(todayKey, toNumber(count)),
  },
  {
    expression: word('(?:later\\s)?today|tonight|this\\s(?:morning|afternoon|evening)'),
    isToday: true,
    read: (_, todayKey) => todayKey,
  },
];

const CALENDAR_DATE_RULES: readonly WrittenDateRule[] = [
  createFullDateRule(),
  {
    expression: word(
      `(?:on\\s)?(?:(${WEEKDAY})\\.?,?\\s)?(${MONTH})\\.?\\s(\\d{1,2})${ORDINAL}?(?:,?\\s(20\\d{2}))?`,
    ),
    read: ([weekday, month, day, year], todayKey) =>
      findNamedMonthDateKey({ weekday, month, day, year }, todayKey),
  },
  {
    expression: word(
      `(?:on\\s)?(?:(${WEEKDAY})\\.?,?\\s)?(?:the\\s)?(\\d{1,2})${ORDINAL}?\\s(?:of\\s)?(${MONTH})\\.?(?:,?\\s(20\\d{2}))?`,
    ),
    // 소문자 "may"는 달이 아니라 조동사일 수 있다("Top 10 may change")
    read: ([weekday, day, month, year], todayKey) =>
      month === 'may' ? null : findNamedMonthDateKey({ weekday, month, day, year }, todayKey),
  },
  {
    expression: word(`${NOT_A_FRACTION}(?:on\\s)?(\\d{1,2})/(\\d{1,2})`),
    read: ([first, second], todayKey) =>
      findCertainSlashDateKey(Number(first), Number(second), todayKey),
  },
  {
    // "on the 5th floor"는 날짜가 아니다
    expression: word(`on\\sthe\\s(\\d{1,2})${ORDINAL}${NOT_A_NAME}`),
    read: ([day], todayKey) => findNearestMonthlyDateKey(todayKey, Number(day)),
  },
  {
    expression: word('(?:at\\s|on\\s)?(?:the\\s)?end\\sof\\s(?:the|this)\\smonth'),
    read: (_, todayKey) => getMonthEndDateKey(todayKey),
  },
];

const WEEKDAY_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(?:on\\s)?(${WEEKDAY})\\safter\\snext`),
    read: ([name], todayKey) => findDateKeyInWeek(name, { todayKey, weeksAhead: 2 }),
  },
  {
    expression: word(`(?:on\\s)?next\\s(${WEEKDAY})${DAY_PART}`),
    read: ([name], todayKey) => findDateKeyInWeek(name, { todayKey, weeksAhead: 1 }),
  },
  {
    expression: word(`(?:on\\s)?this\\s(?:coming\\s)?(${WEEKDAY})${DAY_PART}`),
    read: ([name], todayKey) => findNearestWeekdayDateKey(name, todayKey),
  },
  {
    expression: word(`on\\s(${WEEKDAY})${DAY_PART}`),
    isNearestWeekday: true,
    read: ([name], todayKey) => findNearestWeekdayDateKey(name, todayKey),
  },
  {
    expression: word(`${NAMED_DAY}(${FULL_WEEKDAY})${DAY_PART}(?:${NOT_A_NAME}|${TIMED})`),
    isNearestWeekday: true,
    read: ([name], todayKey) => findNearestWeekdayDateKey(name, todayKey),
  },
  {
    // 줄임말은 시각이 바로 붙었을 때만 요일이다("Fri 3pm", "3pm Fri")
    expression: word(
      `${NAMED_DAY}(?:(${WEEKDAY})\\.?${TIME_AHEAD}|(?<=\\d\\s?[ap]\\.?m\\.?,?\\s)(${WEEKDAY}))`,
    ),
    isNearestWeekday: true,
    read: ([before, after], todayKey) => findNearestWeekdayDateKey(before ?? after, todayKey),
  },
];

const CLOCK_RULES: readonly ClockRule[] = [
  {
    expression: word(`${AT}(half|quarter)\\s(past|to)\\s(${HOUR_WORD}|\\d{1,2})${TIME_DAY_PART}`),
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
    expression: word(`${AT}(?<!high\\s)(?:noon|midday)`),
    read: () => ({ hour: NOON_HOUR, minute: 0, dayPart: 'pm' }),
  },
  {
    // 반복은 요일까지만 읽어 그 뒤의 때를 시각과 함께 읽는다("every Friday night at 8pm"). at이 없으면 am·pm이 있어야 시각이다
    expression: word(
      `(?<=\\bevery\\s.*(?:${WEEKDAY})\\s)(morning|afternoon|evening|night)\\s(?:at\\s|@\\s?|(?=[\\d:]+\\s?[ap]\\.?m\\b))(\\d{1,2})(?::(\\d{2}))?(?:\\s?([ap]\\.?m\\.?))?`,
    ),
    read: ([period, hour, minute, meridiem]) =>
      toDigitalTime(hour, minute, meridiem == null ? period : `${meridiem} ${period}`),
  },
  {
    expression: word(`${AT}(\\d{1,2})(?::(\\d{2}))?\\s?([ap]\\.?m\\.?)(?!\\sclub)`),
    read: ([hour, minute, dayPart]) => toDigitalTime(hour, minute, dayPart),
  },
  {
    expression: word(`(?:at\\s|@\\s?)(\\d{1,2}):(\\d{2})${TIME_DAY_PART}`),
    read: ([hour, minute, dayPart]) => toDigitalTime(hour, minute, dayPart),
  },
  {
    expression: word(`${AT}(\\d{1,2})\\so['’]?clock${TIME_DAY_PART}`),
    read: ([hour, dayPart]) => toDigitalTime(hour, undefined, dayPart),
  },
  {
    // 날짜 바로 뒤에 쓴 수는 이름이 이어져도 시각이다("tonight at 8 movie")
    expression: word(
      `(?<=\\b(?:today|tonight|${TOMORROW}|${FULL_WEEKDAY})\\s)(?:at\\s|@\\s?)(\\d{1,2})${TIME_DAY_PART}`,
    ),
    read: ([hour, dayPart]) => toDigitalTime(hour, undefined, dayPart),
  },
  {
    expression: word(`(?:at\\s|@\\s?)(\\d{1,2})(?:\\s(${TIME_PART})|${NOT_A_NAME})`),
    read: ([hour, dayPart]) => toDigitalTime(hour, undefined, dayPart),
  },
  {
    expression: word('(\\d{1,2}):(\\d{2})'),
    isBareDigits: true,
    read: ([hour, minute]) => toDigitalTime(hour, minute),
  },
];

function findMinutesAfterNow(amount: string | undefined, unit: string | undefined): number {
  const unitMinutes = (unit ?? '').toLowerCase().startsWith('h') ? MINUTES_PER_HOUR : 1;
  const lowered = (amount ?? '').toLowerCase();
  if (lowered.startsWith('half')) {
    return unitMinutes / 2;
  }
  return toNumber(lowered) * unitMinutes;
}

const DELAY_RULES: readonly WrittenDelayRule[] = [
  {
    expression: word(
      'in\\s(\\d{1,3}|an?|half\\san)\\s(minutes?|mins?|hours?|hrs?)(\\sand\\sa\\shalf)?',
    ),
    read: ([amount, unit, half]) =>
      findMinutesAfterNow(amount, unit) + (half == null ? 0 : HALF_HOUR_MINUTES),
  },
];

function findMeridiem(dayPart: string | undefined, hour: number): TitleMeridiem | null {
  const lowered = (dayPart ?? '').toLowerCase();
  if (lowered.includes('morning') || /^a\.?m/u.test(lowered)) {
    return 'AM';
  }
  if (NIGHT.test(lowered)) {
    return hour % NOON_HOUR <= LAST_NIGHT_HOUR_AFTER_MIDNIGHT ? 'AM' : 'PM';
  }
  return /afternoon|evening|^p\.?m/u.test(lowered) ? 'PM' : null;
}

// "tonight 1am"처럼 때를 또 써도 날짜에 붙은 밤은 밤이다
function findNightPart(
  { hour, dayPart }: ClockReading,
  dayWord: TitleWord | null,
): TitleNightPart | null {
  if (NIGHT.test(`${dayWord?.text ?? ''} ${dayPart ?? ''}`)) {
    return 'NIGHT';
  }
  const isDawn = /morning/iu.test(dayPart ?? '') && hour % NOON_HOUR <= LAST_DAWN_HOUR;
  return isDawn ? 'DAWN' : null;
}

function toDigitalTime(hourText = '', minuteText = '0', dayPart?: string): ClockReading {
  return {
    hour: Number(hourText),
    minute: Number(minuteText),
    dayPart,
    isTwentyFourHour: isTwentyFourHourText(hourText),
  };
}

function findClockReading(
  title: string,
  dayWord: TitleWord | null,
): { word: TitleWord; time: ClockReading } | null {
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

function findSpokenTime(title: string, dayWord: TitleWord | null): SpokenTime | null {
  const reading = findClockReading(title, dayWord);
  if (reading == null) {
    return null;
  }
  const { word: found, time } = reading;
  // "tomorrow morning"·"tonight"처럼 날짜에 붙은 말도 오전·오후를 알려 준다
  const dayPart = time.dayPart ?? dayWord?.text;
  return {
    word: found,
    hour: time.hour,
    minute: time.minute,
    meridiem: findTimeMeridiem({
      written: findMeridiem(dayPart, time.hour),
      isTwentyFourHour: time.isTwentyFourHour === true,
    }),
    nightPart: findNightPart(time, dayWord),
    periodWord: null,
  };
}

const ENGLISH_TITLE_GRAMMAR: TitleGrammar = {
  repeatRules: REPEAT_RULES,
  dateRules: [...RELATIVE_DATE_RULES, ...CALENDAR_DATE_RULES, ...WEEKDAY_DATE_RULES],
  delayRules: DELAY_RULES,
  findSpokenTime,
  isLeftAsWritten: (rest) => LEFT_AS_WRITTEN.test(rest),
  isDateLeftUnread: (title) => UNREAD_DATE.test(title) || UNREAD_SHORT_WEEKDAY.test(title),
  neighborDates: NEIGHBOR_DATES,
  timeRange: TIME_RANGE,
  timeSpan: TIME_SPAN,
  spanJoin: /^\s*(?:-|–|to|through|until|till)\s*$/iu,
  vagueDay: VAGUE_DAY,
  dayPartHints: {
    morning: /\b(?:breakfast|wake|sunrise|morning)\b/iu,
    evening: /\b(?:dinner|supper|drinks|evening)\b/iu,
  },
};

export function getEnglishTitleGrammar(): TitleGrammar {
  return ENGLISH_TITLE_GRAMMAR;
}

// 줄임말로 이미 읽은 요일을 마저 쓰는 중("on frid"), "3:"·"3:3", "7p"
const UNFINISHED_WEEKDAY = new RegExp(
  `\\b(${[...WEEKDAY_BY_PREFIX.keys()].join('|')})([a-z]+)$`,
  'iu',
);
const UNFINISHED_CLOCK = /(?<=\d)(?::\d?|\s?[ap]\.?)$/iu;
const LAST_LETTERS = /\s([a-z]+)$/iu;

function isWeekdayUnfinished(prefix: string, rest: string): boolean {
  const written = (prefix + rest).toLowerCase();
  return FULL_WEEKDAY.split('|').some((name) => name !== written && name.startsWith(written));
}

/** 쓰는 중인 마지막 낱말. 다 쓰기 전에는 이름인지 이어 주는 말인지 모른다("Friday a" 뒤의 "at") */
export function findEnglishTextBeforeUnfinishedWord(
  title: string,
): TextBeforeUnfinishedWord | null {
  const weekday = UNFINISHED_WEEKDAY.exec(title);
  if (weekday != null && isWeekdayUnfinished(weekday[1] ?? '', weekday[2] ?? '')) {
    return { text: title.slice(0, -(weekday[2] ?? '').length), isPartOfLastWord: true };
  }
  const clock = UNFINISHED_CLOCK.exec(title);
  if (clock != null) {
    return { text: title.slice(0, clock.index), isPartOfLastWord: true };
  }
  const letters = LAST_LETTERS.exec(title);
  const typed = (letters?.[1] ?? '').toLowerCase();
  return letters != null && CONNECTORS.some((name) => name !== typed && name.startsWith(typed))
    ? { text: title.slice(0, letters.index), isPartOfLastWord: false }
    : null;
}
