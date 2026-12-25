import {
  type DayOfWeek,
  TODO_REPEAT_MONTH_DAY_MAX,
  WEEKDAYS,
  WEEKEND_DAYS,
} from '@aido/api/vocabulary';
import { DAYS_PER_WEEK, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  getMonthEndDateKey,
} from '@src/shared/date/date-key';

import {
  calculateDateKeyInWeek,
  calculateNearestWeekdayDateKey,
  createDailyRepeat,
  createFullDateRule,
  createWeeklyRepeat,
  findAmPmTime,
  findDateKeyOnWeekday,
  findMonthDayDateKey,
  findMonthlyRepeat,
  findNearestMonthlyDateKey,
  findSeparatePeriod,
  findSlashDateKey,
  findTimeMeridiem,
  findTitleWord,
  findUpcomingDateKey,
  findUpcomingDateKeyInMonth,
  getDaytimeMeridiem,
  getNightMeridiem,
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

const WEEKDAY_BY_LETTER = new Map<string, DayOfWeek>([
  ['日', 'SUN'],
  ['月', 'MON'],
  ['火', 'TUE'],
  ['水', 'WED'],
  ['木', 'THU'],
  ['金', 'FRI'],
  ['土', 'SAT'],
]);
const NUMBER_BY_KANJI = new Map<string, number>([
  ['一', 1],
  ['二', 2],
  ['三', 3],
  ['四', 4],
  ['五', 5],
  ['六', 6],
  ['七', 7],
  ['八', 8],
  ['九', 9],
  ['十', 10],
  ['十一', 11],
  ['十二', 12],
]);
const WEEKS_AHEAD_BY_WORD = new Map<string, number>([
  ['今週', 0],
  ['来週', 1],
  ['再来週', 2],
]);
const MONTHS_AHEAD_BY_WORD = new Map<string, number>([
  ['今月', 0],
  ['来月', 1],
  ['再来月', 2],
]);
const HALF_HOUR_MINUTES = 30;
const NOON_HOUR = 12;

// 일본어는 띄어 쓰지 않아 앞뒤 글자로 낱말의 끝을 가린다
const KANJI_NUMBER = '十[一二]?|[一二三四五六七八九]';
const NOT_AFTER_NUMBER = '(?<![\\d一二三四五六七八九十/:.])';
const LETTER = '[月火水木金土日]';
// "月曜日本語"의 日은 뒷말의 글자다
const WEEKDAY_TAIL = '曜(?:日(?!本[語人酒史橋]))?';
const WEEKDAY = `${LETTER}曜`;
// "12月25日(金)"
const WEEKDAY_NOTE = `\\s?[(（](${LETTER})(?:${WEEKDAY_TAIL})?(?:・祝)?[)）]`;
const PERIOD = '[AP]M|午前|午後|早朝|明け方|未明|お昼|昼|夕方|夜中|深夜|(?<![今明毎])[朝晩夜]';
const TIME_AHEAD = `(?=の?\\s?(?:${PERIOD})?の?(?:\\d{1,2}|${KANJI_NUMBER})(?:時(?!間)|:\\d))`;
// "明日の会議の準備"는 오늘 할 일일 수 있다
const PARTICLE = '(?:には|に|は|の(?!.*(?:準備|支度|用意|予習|天気|予定)))?[、,]?';
// 이름이나 제목 속의 날 글자("明日香", "日曜大工", "今日の天気")
const NOT_A_NAME =
  '(?!香|葉|子|的|体|版|号|大工|どうでしょう|ドラマ|ロードショー|劇場|洋画|の.*(?:準備|支度|用意|予習|天気|予定))';

/** 히라가나로 쓴 날은 다른 낱말의 일부일 수 있다("べんきょう", "あすけん") */
function kana(pattern: string): string {
  return `(?:(?<![ぁ-ん])|(?<=[はをがもでとに]))(?:${pattern})(?=[\\s、,のはに\\d一-鿿ァ-ヶ]|$)`;
}

const TODAY = `(?<![日昨])(?:今日中?|本日中?)|今夜|今晩|今夕|今朝|${kana('きょう')}`;
const TOMORROW = `明日|明朝|明晩|${kana('あした|あす')}`;
const DAY_AFTER_TOMORROW = `明後日|${kana('あさって')}`;
const TWO_DAYS_AFTER_TOMORROW = `明[々明]後日|${kana('しあさって')}`;
const DAY_WORD = `今日|本日|明日|明後日|きょう|あした|あさって|\\d{1,2}日(?![後間目分])|\\d{1,2}/\\d{1,2}|${WEEKDAY}`;

// 읽지 못한 반복은 날짜 하나로 옮길 수 없어 제목을 그대로 둔다
const LEFT_AS_WRITTEN = new RegExp(
  `毎年|毎週|隔週|毎月|日おき|日ごと|今週(?!の?${LETTER}曜)|[今来]週末`,
  'u',
);
// 규칙이 읽지 못한 날짜. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다
const UNREAD_DATE =
  /[先今来]週|[先今来]月|[昨今来]年|週末|土日|平日|祝日|昨日|おととい|きのう|明日の|明後日の|[月火水木金土日]曜|月末|末日|年末|年始|\d{1,2}月|\d{1,2}日(?![間目分])|(?<![\d/])\d{1,2}\/\d{1,2}/u;
const NEIGHBOR_DATES = {
  before: new RegExp(
    `(?:${DAY_WORD}|\\d{4}年|[昨今来]年|先週の?|次の|第\\d|最終|先月の?)(?:[・、,〜～~–\\-とやか]|から)?\\s*$`,
    'u',
  ),
  after: new RegExp(
    `^\\s*(?:[・、,〜～~–\\-とやか]|から)?\\s*(?:${DAY_WORD})|^\\s*(?:から|まで|迄|以降|以内|以前|中に|[〜～~])`,
    'u',
  ),
};
const TIME_RANGE = {
  before: /\d(?:時半?|分|:\d{2})\s*[〜～~–-]\s*$/u,
  after: /^\s*(?:まで|迄|以降|以前|[〜～~–-])|^\s*(?:午前|午後)?\d{1,2}(?:時(?!間)|:\d)/u,
};
const CLOCK_HOUR = '(?:午前|午後)?\\d{1,2}(?:時半?(?:\\d{1,2}分)?|:\\d{2})';
const TIME_SPAN = new RegExp(
  `()(${CLOCK_HOUR}(?:から|\\s*[〜～~–-]\\s*)${CLOCK_HOUR}(?:まで|迄)?)`,
  'u',
);
const VAGUE_DAY =
  /()((?:[先今来]週末?|再来週|[先今来]月|[昨今来]年|週末|平日|月末|年末|年始|\d{1,2}月|クリスマス|お?正月|お盆|ゴールデンウィーク|連休|祝日)(?:には?|まで|から|中に))/u;

function word(pattern: string): RegExp {
  return new RegExp(`(\\s*)(${pattern})`, 'u');
}

function toNumber(text: string | undefined): number {
  return NUMBER_BY_KANJI.get(text ?? '') ?? Number(text);
}

function toMinute(text: string | undefined): number {
  return text === '半' ? HALF_HOUR_MINUTES : Number.parseInt(text ?? '0', 10);
}

function toWeekdays(names: string): DayOfWeek[] {
  return [...names.replaceAll(/曜日?/gu, '')].flatMap((letter) => {
    const weekday = WEEKDAY_BY_LETTER.get(letter);
    return weekday == null ? [] : [weekday];
  });
}

function findWeekday(letter: string | undefined): DayOfWeek | null {
  return WEEKDAY_BY_LETTER.get(letter ?? '') ?? null;
}

const LIST_SEPARATOR = '(?:[・、,とや/\\s]{0,2})';
// 한 글자 요일은 뒤에 끝이 보일 때만 요일이다("毎週日本語")
const WEEKDAY_LIST = `(${LETTER}${WEEKDAY_TAIL}(?:${LIST_SEPARATOR}${LETTER}${WEEKDAY_TAIL})*|${LETTER}(?:${LIST_SEPARATOR}${LETTER})+(?:${WEEKDAY_TAIL})?|${LETTER}(?=[\\sに、,\\d]|$))`;

const REPEAT_RULES: readonly WrittenRepeatRule[] = [
  {
    expression: word(`(?:平日は?毎日|毎週平日|毎平日)${PARTICLE}`),
    read: () => createWeeklyRepeat(WEEKDAYS, 1),
  },
  {
    expression: word(`毎週末${PARTICLE}`),
    read: () => createWeeklyRepeat(WEEKEND_DAYS, 1),
  },
  {
    expression: word(`(?:毎日(?!新聞|放送)|毎朝|毎晩|毎夜)${PARTICLE}`),
    read: () => createDailyRepeat(),
  },
  {
    expression: word(`(毎週|隔週)[の\\s]?${WEEKDAY_LIST}${PARTICLE}`),
    read: ([every, names = '']) => createWeeklyRepeat(toWeekdays(names), every === '隔週' ? 2 : 1),
  },
  {
    expression: word(`毎月(\\d{1,2})日${PARTICLE}`),
    read: ([day]) => findMonthlyRepeat(Number(day)),
  },
  {
    // 없는 날은 그 달 말일이라 31일 반복이 곧 말일 반복이다
    expression: word(`毎月(?:月?末日?)${PARTICLE}`),
    read: () => findMonthlyRepeat(TODO_REPEAT_MONTH_DAY_MAX),
  },
];

const RELATIVE_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(?:${TWO_DAYS_AFTER_TOMORROW})${PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 3),
  },
  {
    expression: word(`(?:${DAY_AFTER_TOMORROW})${NOT_A_NAME}${PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 2),
  },
  {
    expression: word(`(?:${TOMORROW})${NOT_A_NAME}${PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 1),
  },
  {
    expression: word(`(?:${TODAY})${NOT_A_NAME}${PARTICLE}`),
    isToday: true,
    read: (_, todayKey) => todayKey,
  },
  {
    expression: word(`${NOT_AFTER_NUMBER}(\\d{1,3}|${KANJI_NUMBER})日後${PARTICLE}`),
    read: ([count], todayKey) => addDaysToDateKey(todayKey, toNumber(count)),
  },
  {
    expression: word(`${NOT_AFTER_NUMBER}(\\d{1,2}|${KANJI_NUMBER})週間後${PARTICLE}`),
    read: ([count], todayKey) => addDaysToDateKey(todayKey, toNumber(count) * DAYS_PER_WEEK),
  },
  {
    expression: word(`${NOT_AFTER_NUMBER}(\\d{1,2}|${KANJI_NUMBER})[ヶケかカヵ]月後${PARTICLE}`),
    read: ([count], todayKey) => addMonthsToDateKey(todayKey, toNumber(count)),
  },
];

const CALENDAR_DATE_RULES: readonly WrittenDateRule[] = [
  createFullDateRule(),
  {
    expression: word(`(\\d{4})年(\\d{1,2})月(\\d{1,2})日(?:${WEEKDAY_NOTE})?${PARTICLE}`),
    read: ([year, month, day, note], todayKey) =>
      findDateKeyOnWeekday(
        findUpcomingDateKey(todayKey, {
          year: Number(year),
          month: Number(month),
          day: Number(day),
        }),
        findWeekday(note),
      ),
  },
  {
    expression: word(
      `(?<![\\d年])(\\d{1,2})月(\\d{1,2})日(?![間目分生])(?:${WEEKDAY_NOTE}|(${LETTER})${WEEKDAY_TAIL})?${PARTICLE}`,
    ),
    read: ([month, day, note, name], todayKey) =>
      findDateKeyOnWeekday(
        findMonthDayDateKey(todayKey, { month: Number(month), day: Number(day) }),
        findWeekday(note ?? name),
      ),
  },
  {
    expression: word(`(再来月|来月|今月)の?(\\d{1,2})日(?:${WEEKDAY_NOTE})?${PARTICLE}`),
    read: ([monthWord = '', day, note], todayKey) => {
      const monthsAhead = MONTHS_AHEAD_BY_WORD.get(monthWord);
      return monthsAhead == null
        ? null
        : findDateKeyOnWeekday(
            findUpcomingDateKeyInMonth(todayKey, { day: Number(day), monthsAhead }),
            findWeekday(note),
          );
    },
  },
  {
    // 날수("3日間", "3日に一回")와 헷갈려 요일·시각·"に"가 붙은 날만 읽는다
    expression: word(
      `(?<![\\d年月/.])(\\d{1,2})日(?:${WEEKDAY_NOTE}${PARTICLE}|の?${TIME_AHEAD}|に(?!\\s?(?:[\\d一二三]|わたり)))`,
    ),
    read: ([day, note], todayKey) =>
      findDateKeyOnWeekday(findNearestMonthlyDateKey(todayKey, Number(day)), findWeekday(note)),
  },
  {
    expression: word(
      `(?<![\\d/.])(\\d{1,2})/(\\d{1,2})(?![\\d/])(?:${WEEKDAY_NOTE})?(の?${TIME_AHEAD})?${PARTICLE}`,
    ),
    read: ([month, day, note, timed], todayKey) =>
      findSlashDateKey(todayKey, {
        month: Number(month),
        day: Number(day),
        weekday: findWeekday(note),
        isTimed: timed != null,
      }),
  },
  {
    expression: word(`(?<!年)(来月|今月)?の?(?:月末|末日?(?=[\\sにの、]))${PARTICLE}`),
    read: ([monthWord], todayKey) =>
      getMonthEndDateKey(monthWord === '来月' ? addMonthsToDateKey(todayKey, 1) : todayKey),
  },
];

const WEEKDAY_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(再来週|来週|今週)の?(${LETTER})${WEEKDAY_TAIL}${NOT_A_NAME}${PARTICLE}`),
    read: ([weekWord = '', letter], todayKey) => {
      const weekday = findWeekday(letter);
      const weeksAhead = WEEKS_AHEAD_BY_WORD.get(weekWord);
      return weekday == null || weeksAhead == null
        ? null
        : calculateDateKeyInWeek(todayKey, { weekday, weeksAhead });
    },
  },
  {
    expression: word(`(?:今度の)?(${LETTER})${WEEKDAY_TAIL}${NOT_A_NAME}${PARTICLE}`),
    isNearestWeekday: true,
    read: ([letter], todayKey) => {
      const weekday = findWeekday(letter);
      return weekday == null ? null : calculateNearestWeekdayDateKey(todayKey, weekday);
    },
  },
];

const DELAY_RULES: readonly WrittenDelayRule[] = [
  {
    expression: word(
      `${NOT_AFTER_NUMBER}(\\d{1,2}|${KANJI_NUMBER})時間(半|\\d{1,2}分)?後${PARTICLE}`,
    ),
    read: ([hours, minutes]) => toNumber(hours) * MINUTES_PER_HOUR + toMinute(minutes),
  },
  {
    expression: word(`(?<![\\d時])(\\d{1,3})分後${PARTICLE}`),
    read: ([minutes]) => toMinute(minutes),
  },
];

const TIME_PARTICLE =
  '(?:頃に?|ごろに?|過ぎに?|すぎに?|ちょうどに?|から|には|に|は|の(?!おやつ)|[〜～~](?!\\s?(?:午前|午後)?\\d))?[、,]?';
// 한자로 바꾸기 전에도 읽는다("15じ"). "3じかん"은 시간이다
const HOUR = '(?:時|じ(?=\\s|$|に(?:[^ぁ-ん]|$)|の|から))';
const SPOKEN_TIME = word(
  `(?:(${PERIOD})の?)?${NOT_AFTER_NUMBER}(\\d{1,2}|${KANJI_NUMBER})${HOUR}(半|\\d{1,2}分)?(?![\\d間代期点給差前半分])${TIME_PARTICLE}`,
);
const DIGITAL_TIME = word(
  `(?:(${PERIOD})の?)?(?<![\\d/:.])(\\d{1,2}):(\\d{2})(?![\\d:])(?:(頃に?|ごろに?|に(?!対))|から|の|[〜～~](?!\\s?(?:午前|午後)?\\d))?`,
);
const NOON = word(`(?:お?昼の?)?正午${TIME_PARTICLE}`);
const SEPARATE_PERIOD = '深夜|夜中|夜|晩|未明|明け方|早朝|午後';
const SEPARATE_PERIODS = {
  // 띄어 쓰지 않아 뒤 글자로 가른다. "夜ご飯"·"夜勤"의 夜는 할 일의 이름이다
  afterDay: new RegExp(
    `^(\\s?)((${SEPARATE_PERIOD})(?:(?:には|に)[、,]?|[、,]|(?=\\s|$|[ァ-ヿ])))`,
    'u',
  ),
  withParticle: new RegExp(`(^|[\\s、,])((${SEPARATE_PERIOD})(?:には|に)[、,]?)`, 'u'),
};
// "一時停止"·"一時帰国"의 一時는 "잠시"다
const TEMPORARILY = /^一時(?!半|に|から|頃|ごろ)/u;

function findMeridiem(period: string | undefined, hour: number): TitleMeridiem | null {
  if (period == null) {
    return null;
  }
  if (/AM|午前|朝|明け方|未明/u.test(period)) {
    return 'AM';
  }
  if (/夜|晩/u.test(period)) {
    return getNightMeridiem(hour);
  }
  if (/昼/u.test(period)) {
    return getDaytimeMeridiem(hour);
  }
  return /PM|午後|夕/u.test(period) ? 'PM' : null;
}

// "今夜"·"毎晩"처럼 날짜에 붙은 말도 밤이다
function findNightPart(
  period: string | undefined,
  dayWord: TitleWord | null,
): TitleNightPart | null {
  if (/夜|晩/u.test(`${dayWord?.text ?? ''}${period ?? ''}`)) {
    return 'NIGHT';
  }
  return /未明|明け方|早朝/u.test(period ?? '') ? 'DAWN' : null;
}

function findWrittenTime(title: string, dayWord: TitleWord | null): SpokenTime | null {
  const noon = findTitleWord(title, NOON);
  if (noon != null) {
    return {
      word: noon,
      hour: NOON_HOUR,
      minute: 0,
      meridiem: 'PM',
      nightPart: null,
      periodWord: null,
    };
  }
  const spoken = findTitleWord(title, SPOKEN_TIME);
  const digital = findTitleWord(title, DIGITAL_TIME);
  const isSpoken = spoken != null && !TEMPORARILY.test(title.slice(spoken.start));
  const found = isSpoken ? spoken : digital;
  if (found == null) {
    return null;
  }
  const [period, hourText = '', minuteText = '', particle] = found.groups;
  const isTime =
    isSpoken ||
    period != null ||
    particle != null ||
    isClockNotation(title, found, { hourText, minuteText, dayWord });
  const hour = toNumber(hourText);
  // "今夜8時"처럼 날짜에 붙은 말도 오전·오후를 알려 준다
  const periodWord = period == null ? findSeparatePeriod(title, dayWord, SEPARATE_PERIODS) : null;
  const writtenPeriod = period ?? periodWord?.groups[0];
  const meridiem = findMeridiem(writtenPeriod ?? dayWord?.text, hour);
  return isTime
    ? {
        word: found,
        hour,
        minute: toMinute(minuteText === '' ? undefined : minuteText),
        meridiem: findTimeMeridiem({
          written: meridiem,
          isTwentyFourHour: isTwentyFourHourText(hourText),
        }),
        nightPart: findNightPart(writtenPeriod, dayWord),
        periodWord,
      }
    : null;
}

function findSpokenTime(title: string, dayWord: TitleWord | null): SpokenTime | null {
  const time = findWrittenTime(title, dayWord);
  if (time != null) {
    return time;
  }
  const amPmTime = findAmPmTime(title);
  return amPmTime == null ? null : { ...amPmTime, nightPart: findNightPart(undefined, dayWord) };
}

const JAPANESE_TITLE_GRAMMAR: TitleGrammar = {
  repeatRules: REPEAT_RULES,
  dateRules: [...RELATIVE_DATE_RULES, ...CALENDAR_DATE_RULES, ...WEEKDAY_DATE_RULES],
  delayRules: DELAY_RULES,
  findSpokenTime,
  isLeftAsWritten: (rest) => LEFT_AS_WRITTEN.test(rest),
  isDateLeftUnread: (title) => UNREAD_DATE.test(title),
  neighborDates: NEIGHBOR_DATES,
  timeRange: TIME_RANGE,
  timeSpan: TIME_SPAN,
  spanJoin: /^\s*(?:から|[〜～~–-])\s*$/u,
  vagueDay: VAGUE_DAY,
  dayPartHints: {
    morning: /朝食|朝ご飯|朝ごはん|朝活|起床|起きる|モーニング/u,
    evening: /夕食|夕飯|晩ご飯|晩ごはん|夜ご飯|夜ごはん|飲み会|ディナー/u,
  },
};

export function getJapaneseTitleGrammar(): TitleGrammar {
  return JAPANESE_TITLE_GRAMMAR;
}

/** 로마자로 치는 중인 마지막 글자("明日k"). 가나로 바뀌기 전에는 새 낱말의 첫소리다 */
export function findJapaneseTextBeforeUnfinishedWord(
  title: string,
): TextBeforeUnfinishedWord | null {
  const text = title.replace(/[a-zａ-ｚ]{1,3}$/iu, '');
  return text === title ? null : { text, isPartOfLastWord: false };
}
