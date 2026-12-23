import {
  type DayOfWeek,
  TODO_REPEAT_MONTH_DAY_MAX,
  WEEKDAYS,
  WEEKEND_DAYS,
} from '@aido/api/vocabulary';
import { MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { addDaysToDateKey, getMonthEndDateKey } from '@src/shared/date/date-key';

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

const WEEKDAY_BY_LETTER = new Map<string, DayOfWeek>([
  ['일', 'SUN'],
  ['월', 'MON'],
  ['화', 'TUE'],
  ['수', 'WED'],
  ['목', 'THU'],
  ['금', 'FRI'],
  ['토', 'SAT'],
]);
const HOUR_BY_NUMBER_WORD = new Map<string, number>([
  ['한', 1],
  ['두', 2],
  ['세', 3],
  ['네', 4],
  ['다섯', 5],
  ['여섯', 6],
  ['일곱', 7],
  ['여덟', 8],
  ['아홉', 9],
  ['열', 10],
  ['열한', 11],
  ['열두', 12],
]);
const DAYS_BY_COUNT_WORD = new Map<string, number>([
  ['하루', 1],
  ['이틀', 2],
  ['사흘', 3],
  ['나흘', 4],
  ['닷새', 5],
  ['일주일', 7],
  ['열흘', 10],
  ['보름', 15],
]);
const MORNING_PERIODS = new Set(['오전', '새벽', '아침']);
// "밤 1시"는 새벽이다. 밤 12시는 오늘 밤인지 자정인지 갈려 읽지 않는다
const LAST_NIGHT_HOUR_AFTER_MIDNIGHT = 5;
const HALF_HOUR_MINUTES = 30;
const NOON_HOUR = 12;

// 기간("금요일까지")과 읽지 못한 반복("매년")은 날짜 하나로 옮길 수 없어 제목을 그대로 둔다
const LEFT_AS_WRITTEN =
  /(^|\s)(매일|매주|매월|매달|매년|격주)|마다(\s|$)|까지(\s|$)|부터(\s|$)|이번\s?주(말)?(\s|$)(?!\s*[일월화수목금토]요일)|다음\s?주말/u;

// 규칙이 읽지 못한 날짜. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다("25일 3시 회의")
const UNREAD_DATE =
  /(^|\s)(\d{1,2}일(에|날)?|주말에?|(지난|이번|다음|다다음)\s?[주달]|담[주달]|[월화수목금토일]요일|(\d{4}|작|올|내)[년해]|\d{1,2}월|[월연]말|어제|그제|\d{1,2}[/.]\d{1,2}\.?|\d{4}[-./]\d{1,2}\S*)(?=[\s,~-]|$)/u;
const DAY_WORD = '오늘|내일|낼|모레|글피|\\d{1,2}일|[월화수목금토일]요일';
// 읽은 날짜에 다른 날짜나 해가 이어지면 하나만 골라 읽을 수 없다
const NEIGHBOR_DATES = {
  before: new RegExp(
    `(^|\\s)(${DAY_WORD}|\\d{4}년|올해|내년|작년|지난)(이?나|이?랑|하고|[과와])?\\s*[,·~-]?\\s*$`,
    'u',
  ),
  after: new RegExp(`^\\s*(?:[,·~-]\\s*)?(?:${DAY_WORD})|^\\s*[~-]\\s*\\d{1,2}(?![\\d:시])`, 'u'),
};
const TIME_RANGE = { before: /\d(시|:\d{2})\s*[~-]\s*$/u, after: /^\s*[~-]\s*(오전|오후)?\s?\d/u };

function word(pattern: string): RegExp {
  return new RegExp(`(^|\\s)(${pattern})(?=\\s|$)`, 'u');
}

function toWeekdays(letters: string): DayOfWeek[] {
  return [...letters].flatMap((letter) => {
    const weekday = WEEKDAY_BY_LETTER.get(letter);
    return weekday == null ? [] : [weekday];
  });
}

function toWeeksAhead(weekWord: string | undefined): number | null {
  if (weekWord == null) {
    return null;
  }
  if (weekWord.startsWith('다다음')) {
    return 2;
  }
  return weekWord.startsWith('이번') ? 0 : 1;
}

const WEEKDAY_LIST = '([일월화수목금토](?:[,·\\s]{0,2}[일월화수목금토])*)(?:요일)?';

const REPEAT_RULES: readonly WrittenRepeatRule[] = [
  { expression: word('매일'), read: () => createDailyRepeat() },
  {
    expression: word('(평일|주말)마다'),
    read: ([days]) => createWeeklyRepeat(days === '평일' ? WEEKDAYS : WEEKEND_DAYS, 1),
  },
  {
    expression: word(`(매주|격주)\\s?${WEEKDAY_LIST}(?:마다|에)?`),
    read: ([every, letters = '']) =>
      createWeeklyRepeat(toWeekdays(letters), every === '격주' ? 2 : 1),
  },
  {
    expression: word('([일월화수목금토])요일마다'),
    read: ([letter = '']) => createWeeklyRepeat(toWeekdays(letter), 1),
  },
  {
    expression: word('(?:매월|매달)\\s?(\\d{1,2})일(?:마다|에)?'),
    read: ([day]) => {
      const monthDay = Number(day);
      return 1 <= monthDay && monthDay <= TODO_REPEAT_MONTH_DAY_MAX
        ? createMonthlyRepeat(monthDay)
        : null;
    },
  },
];

const DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word('(내일\\s?모레|모레)에?'),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 2),
  },
  { expression: word('글피에?'), read: (_, todayKey) => addDaysToDateKey(todayKey, 3) },
  { expression: word('(내일|낼)'), read: (_, todayKey) => addDaysToDateKey(todayKey, 1) },
  { expression: word('오늘'), read: (_, todayKey) => todayKey },
  {
    expression: word(`(${[...DAYS_BY_COUNT_WORD.keys()].join('|')}|\\d{1,3}일)\\s?(뒤|후)에?`),
    read: ([count = ''], todayKey) =>
      addDaysToDateKey(todayKey, DAYS_BY_COUNT_WORD.get(count) ?? Number.parseInt(count, 10)),
  },
  {
    expression: word('(\\d{4})년\\s?(\\d{1,2})월\\s?(\\d{1,2})일에?'),
    read: ([year, month, day], todayKey) => {
      const dateKey = findDateKey(Number(year), Number(month), Number(day));
      return dateKey != null && todayKey <= dateKey ? dateKey : null;
    },
  },
  {
    expression: word('(다다음\\s?주|다음\\s?주|담주|이번\\s?주)\\s?([일월화수목금토])요일에?'),
    read: ([weekWord, letter = ''], todayKey) => {
      const weekday = WEEKDAY_BY_LETTER.get(letter);
      return weekday == null
        ? null
        : calculateWeekdayDateKey(todayKey, weekday, toWeeksAhead(weekWord));
    },
  },
  {
    expression: word('([일월화수목금토])요일에?'),
    isNearestWeekday: true,
    read: ([letter = ''], todayKey) => {
      const weekday = WEEKDAY_BY_LETTER.get(letter);
      return weekday == null ? null : calculateWeekdayDateKey(todayKey, weekday, null);
    },
  },
  {
    expression: word('(\\d{1,2})월\\s?(\\d{1,2})일에?'),
    read: ([month, day], todayKey) => findMonthDayDateKey(todayKey, Number(month), Number(day)),
  },
  {
    expression: word('(이번\\s?달\\s?말|말일)에?'),
    read: (_, todayKey) => getMonthEndDateKey(todayKey),
  },
];

const TIME_AFTER_NOW = word('(\\d{1,2})(시간|분)\\s?(뒤|후)에?');
const HOUR_WORDS = '열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열';
const SPOKEN_TIME = word(
  `(이따\\s?)?(오전|오후|새벽|아침|낮|저녁|밤)?\\s?(\\d{1,2}|${HOUR_WORDS})시(?!\\s바삐)(?:\\s?(반|\\d{1,2}분))?에?`,
);
const DIGITAL_TIME = word('(이따\\s?)?(오전|오후)?\\s?(\\d{1,2}):(\\d{2})(에)?');

function findMeridiem(period: string | undefined, hour: number): TitleMeridiem | null {
  if (period == null) {
    return null;
  }
  const isMorning =
    MORNING_PERIODS.has(period) || (period === '밤' && hour <= LAST_NIGHT_HOUR_AFTER_MIDNIGHT);
  return isMorning ? 'AM' : 'PM';
}

function findDigitalTime(title: string, dayWord: TitleWord | null): TitleWord | null {
  const found = findTitleWord(title, DIGITAL_TIME);
  if (found == null) {
    return null;
  }
  const [later, period, hourText = '', minuteText = '', particle] = found.groups;
  const isMarkedAsTime = later != null || period != null || particle != null;
  return isMarkedAsTime || isClockNotation(title, found, { hourText, minuteText, dayWord })
    ? found
    : null;
}

function findClockTime(
  title: string,
  { repeat, date }: Pick<WrittenSchedule, 'repeat' | 'date'>,
  clock: TitleScheduleClock,
): WrittenTime | null {
  const spoken = findTitleWord(title, SPOKEN_TIME);
  const found = spoken ?? findDigitalTime(title, repeat?.word ?? date?.word ?? null);
  if (found == null) {
    return null;
  }
  const [, period, hourText = '', minuteText = '0'] = found.groups;
  const hour = HOUR_BY_NUMBER_WORD.get(hourText) ?? Number(hourText);
  if (period === '밤' && hour === NOON_HOUR) {
    return null;
  }
  const time = findWrittenClockTime(hour, {
    minute: minuteText === '반' ? HALF_HOUR_MINUTES : Number.parseInt(minuteText, 10),
    meridiem: isTwentyFourHourText(hourText) ? 'AM' : findMeridiem(period, hour),
    writtenDateKey: date?.dateKey ?? null,
    isRepeating: repeat != null,
    clock,
  });
  return time == null ? null : { word: found, ...time };
}

/** 한국어 제목에서 날짜·시각·반복을 읽는다. 애매하면 읽지 않는다 */
export function findKoreanWrittenSchedule(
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
      Number(amount) * (unit === '분' ? 1 : MINUTES_PER_HOUR),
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
  const isDateLeftUnread = repeat == null && date == null && UNREAD_DATE.test(title);
  return isDateLeftUnread ? null : { repeat, date: withUpcomingWeekday(date, time, clock), time };
}
