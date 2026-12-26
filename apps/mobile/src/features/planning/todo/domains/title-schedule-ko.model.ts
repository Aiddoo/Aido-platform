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
  ['일', 'SUN'],
  ['월', 'MON'],
  ['화', 'TUE'],
  ['수', 'WED'],
  ['목', 'THU'],
  ['금', 'FRI'],
  ['토', 'SAT'],
]);
const NUMBER_BY_WORD = new Map<string, number>([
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
/** 받아쓴 글은 "삼십 분"처럼 숫자를 한글로 적기도 한다 */
const SINO_DIGITS = '일이삼사오육칠팔구';
const DAYS_BY_COUNT_WORD = new Map<string, number>([
  ['하루', 1],
  ['이틀', 2],
  ['사흘', 3],
  ['나흘', 4],
  ['닷새', 5],
  ['엿새', 6],
  ['이레', 7],
  ['일주일', 7],
  ['여드레', 8],
  ['아흐레', 9],
  ['열흘', 10],
  ['보름', 15],
]);
const WEEKS_AHEAD_BY_WORD = new Map<string, number>([
  ['이번주', 0],
  ['금주', 0],
  ['다음주', 1],
  ['담주', 1],
  ['차주', 1],
  ['다다음주', 2],
  ['다음다음주', 2],
  ['다담주', 2],
]);
const MONTHS_AHEAD_BY_WORD = new Map<string, number>([
  ['이번달', 0],
  ['다음달', 1],
  ['담달', 1],
]);
const MORNING_PERIODS = new Set(['오전', '새벽', '아침']);
const NIGHT_PART_BY_PERIOD = new Map<string, TitleNightPart>([
  ['밤', 'NIGHT'],
  ['새벽', 'DAWN'],
]);
const HALF_HOUR_MINUTES = 30;
const NOON_HOUR = 12;

const WEEKDAY = '[일월화수목금토](?:요일|욜)';
const WEEKDAY_LETTER = '([일월화수목금토])(?:요일|욜)';
const WEEKDAY_IN_PARENTHESES = '\\s?\\(([일월화수목금토])(?:요일)?\\)';
// "12월 25일(금)", "12월 25일 금요일"
const WEEKDAY_NOTE = `(?:${WEEKDAY_IN_PARENTHESES}|\\s${WEEKDAY_LETTER})?`;
const WEEKDAY_LIST =
  '([일월화수목금토](?:요일|욜)?(?:(?:[,·/\\s]{0,2}|\\s?(?:이?랑|하고|[과와])\\s?)[일월화수목금토](?:요일|욜)?)*)';
const NUMBER_WORD = '열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열';
// "이 일 뒤에"·"이 분 만나기"는 수가 아니라 가리키는 말이라 한 자리는 헷갈리지 않는 것만 읽는다
const SINO_DAYS = `(?:[이삼]?십[${SINO_DIGITS}]?|[삼사오육칠팔구])일`;
const SINO_MINUTES = `(?:[이삼사오]?십[${SINO_DIGITS}]?|오)\\s?분`;
const MINUTES = `(?:\\d{1,2}분|${SINO_MINUTES})`;
const PERIOD = '오전|오후|새벽|아침|낮|저녁|밤';
// "25일 3시"처럼 바로 뒤에 시각이 오는 자리. "3일 3시간"은 시각이 아니다
const TIME_AHEAD = `(?=\\s?(?:${PERIOD})?\\s?\\d{1,2}(?:시(?!간)|:\\d))`;
// 끝을 안 쓴 "10:00~"는 시작 시각이다
const OPEN_END = '~(?!\\s?(?:오전|오후)?\\s?\\d)';
const LATER = '(?:(?:뒤|후)에?|있다가?)';
const PARTICLE = '(?:에는|에|엔|은|는)?';
const ABOUT_PARTICLE = `(?:쯤(?:에|엔)?|${PARTICLE})`;

// 기간("금요일까지")과 읽지 못한 반복("매년")은 날짜 하나로 옮길 수 없어 제목을 그대로 둔다. "3시부터"는 시작 시각이다
const LEFT_AS_WRITTEN =
  /(^|\s)(매일|매주|매월|매달|매년|격주)|마다(\s|$)|까지(\s|$)|(?<![시분반\d])부터(\s|$)|이번\s?주(말)?(\s|$)(?!\s*[일월화수목금토](?:요일|욜))|다음\s?주말/u;

// 규칙이 읽지 못한 날짜. 시각만 읽으면 오늘 할 일이 되므로 시각도 읽지 않는다("다음 주 3시 회의")
const UNREAD_DATE =
  /(^|\s)(\d{1,2}일(에|날)?|주말에?|주중에?|평일에?|월수금?|화목토?|토일|(지난|이번|다음|다다음|다음\s?다음)\s?[주달]|다?담[주달]|[월화수목금토일](요일|욜)|(\d{4}|작|올|내)[년해]|\d{1,2}월|[월연]말|어제|그제|\d{1,2}[/.]\d{1,2}\.?|\d{4}[-./]\d{1,2}\S*)(?=[\s,~(-]|$)/u;
const DAY_WORD = `오늘|내일|낼|모레|그?글피|\\d{1,2}일|\\d{1,2}/\\d{1,2}|${WEEKDAY}`;
// 읽은 날짜에 다른 날짜나 해, 몇째 주가 이어지면 하나만 골라 읽을 수 없다
const NEIGHBOR_DATES = {
  before: new RegExp(
    `(^|\\s)(${DAY_WORD}|\\d{4}년|올해|내년|작년|(?:지난|저번|다음)\\s?[주달]?|(?:[첫둘셋넷]째|마지막|\\d주차?)\\s?주?)(이?나|이?랑|하고|[과와])?\\s*[,·~-]?\\s*$`,
    'u',
  ),
  after: new RegExp(`^\\s*(?:[,·~-]\\s*)?(?:${DAY_WORD})|^\\s*[~-]\\s*\\d{1,2}(?![\\d:시])`, 'u'),
};
const TIME_RANGE = {
  before: /\d(시|:\d{2})(\s*[~-]|이?나|에서)\s*$/u,
  after: /^\s*[~-]\s*(오전|오후)?\s?\d|^\s(오전|오후)?\s?\d{1,2}(시(?!간)|:\d)/u,
};

// "내일3시"처럼 시각을 붙여 쓰기도 한다. 그 밖의 낱말에 붙은 글("내일배움카드")은 이름이다
function word(pattern: string): RegExp {
  return new RegExp(
    `(^|[\\s,])(${pattern})(?=[\\s,.!?]|$|(?:${PERIOD}|정오)|\\d{1,2}(?:시|:\\d|$))`,
    'u',
  );
}

// 때나 날짜 뒤에 쓴 시각은 할 일을 붙여 써도 읽는다("오후 3시치과"). "3시간"·"3시리즈"는 시각이 아니다
const GLUED_TODO = `(?<=(?:${PERIOD}|오늘|내일|낼|모레|글피|일|욜)\\s?\\d{1,2}시)(?=[가-힣])(?!간|까|부|반|쯤|경|[에엔은는이나랑와과도만로]|하고|리즈|즌|대|장|점|스)`;

function timeWord(pattern: string): RegExp {
  return new RegExp(
    `(^|[\\s,]|(?<=오늘|내일|낼|모레|글피|일|욜|주말|\\)|□))(${pattern})(?:(?=[\\s,.!?]|$)|${GLUED_TODO})`,
    'u',
  );
}

function toSinoNumber(text: string): number {
  const [tens = '', ones = ''] = text.includes('십') ? text.split('십') : ['', text];
  const toDigit = (letter: string) => (letter === '' ? 0 : SINO_DIGITS.indexOf(letter) + 1);
  return (text.includes('십') ? Math.max(toDigit(tens), 1) * 10 : 0) + toDigit(ones);
}

function toNumber(text = ''): number {
  return (
    NUMBER_BY_WORD.get(text) ?? (/^\d/u.test(text) ? Number.parseInt(text, 10) : toSinoNumber(text))
  );
}

function toMinute(text = ''): number {
  return text === '반' ? HALF_HOUR_MINUTES : toNumber(text.replace(/\s?분$/u, ''));
}

function toWeekdays(names: string): DayOfWeek[] {
  return [...names.replaceAll(/요일|욜/gu, '')].flatMap((letter) => {
    const weekday = WEEKDAY_BY_LETTER.get(letter);
    return weekday == null ? [] : [weekday];
  });
}

function findWeekday(...letters: (string | undefined)[]): DayOfWeek | null {
  return toWeekdays(letters.join('')).at(0) ?? null;
}

function findMonthsAhead(monthWord: string): number | null {
  return MONTHS_AHEAD_BY_WORD.get(monthWord.replaceAll(/\s/gu, '')) ?? null;
}

const REPEAT_RULES: readonly WrittenRepeatRule[] = [
  { expression: word('매일(?:마다)?|날마다'), read: () => createDailyRepeat() },
  {
    expression: word('(평일|주말)마다|매주\\s?(평일|주말)(?:마다|에)?'),
    read: ([everyDays, days]) =>
      createWeeklyRepeat((everyDays ?? days) === '평일' ? WEEKDAYS : WEEKEND_DAYS, 1),
  },
  {
    expression: word(`(매주|격주)\\s?${WEEKDAY_LIST}(?:마다|에)?`),
    read: ([every, names = '']) => createWeeklyRepeat(toWeekdays(names), every === '격주' ? 2 : 1),
  },
  {
    expression: word(`${WEEKDAY_LETTER}마다`),
    read: ([letter = '']) => createWeeklyRepeat(toWeekdays(letter), 1),
  },
  {
    expression: word('(?:매월|매달)\\s?(\\d{1,2})일(?:마다|에)?'),
    read: ([day]) => findMonthlyRepeat(Number(day)),
  },
  {
    // 없는 날은 그 달 말일이라 31일 반복이 곧 말일 반복이다
    expression: word('(?:매월|매달)\\s?말일?(?:마다|에)?'),
    read: () => findMonthlyRepeat(TODO_REPEAT_MONTH_DAY_MAX),
  },
];

const RELATIVE_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(`(?:(?:내일|낼)\\s?모레|모레)${ABOUT_PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 2),
  },
  {
    expression: word(`그글피${ABOUT_PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 4),
  },
  {
    expression: word(`글피${ABOUT_PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 3),
  },
  {
    expression: word(`(?:내일|낼|명일)${ABOUT_PARTICLE}`),
    read: (_, todayKey) => addDaysToDateKey(todayKey, 1),
  },
  {
    expression: word(`(?:오늘|금일)${ABOUT_PARTICLE}`),
    isToday: true,
    read: (_, todayKey) => todayKey,
  },
  {
    expression: word(
      `(?:한\\s)?(${[...DAYS_BY_COUNT_WORD.keys()].join('|')}|\\d{1,3}일|${SINO_DAYS})\\s?${LATER}`,
    ),
    read: ([count = ''], todayKey) =>
      addDaysToDateKey(
        todayKey,
        DAYS_BY_COUNT_WORD.get(count) ?? toNumber(count.replace(/일$/u, '')),
      ),
  },
  {
    expression: word(`(\\d{1,2}|한|두|세|네|이|삼)\\s?주일?\\s?${LATER}`),
    read: ([count], todayKey) => addDaysToDateKey(todayKey, toNumber(count) * DAYS_PER_WEEK),
  },
  {
    expression: word(`(\\d{1,2}|한|두|세|네)\\s?(?:개월|달)\\s?${LATER}`),
    read: ([count], todayKey) => addMonthsToDateKey(todayKey, toNumber(count)),
  },
];

const CALENDAR_DATE_RULES: readonly WrittenDateRule[] = [
  createFullDateRule(),
  {
    expression: word(`(\\d{4})년\\s?(\\d{1,2})월\\s?(\\d{1,2})일${WEEKDAY_NOTE}에?`),
    read: ([year, month, day, note, name], todayKey) =>
      findDateKeyOnWeekday(
        findUpcomingDateKey(todayKey, {
          year: Number(year),
          month: Number(month),
          day: Number(day),
        }),
        findWeekday(note, name),
      ),
  },
  {
    expression: word(`(?<!년\\s?)(\\d{1,2})월\\s?(\\d{1,2})일${WEEKDAY_NOTE}${PARTICLE}`),
    read: ([month, day, note, name], todayKey) =>
      findDateKeyOnWeekday(
        findMonthDayDateKey(todayKey, { month: Number(month), day: Number(day) }),
        findWeekday(note, name),
      ),
  },
  {
    expression: word(`(다음\\s?달|담달|이번\\s?달)\\s?(\\d{1,2})일${WEEKDAY_NOTE}${PARTICLE}`),
    read: ([monthWord = '', day, note, name], todayKey) => {
      const monthsAhead = findMonthsAhead(monthWord);
      return monthsAhead == null
        ? null
        : findDateKeyOnWeekday(
            findUpcomingDateKeyInMonth(todayKey, { day: Number(day), monthsAhead }),
            findWeekday(note, name),
          );
    },
  },
  {
    // 날수("3일 연휴", "3일에 한 번")와 헷갈려 요일·시각·"에"가 붙은 날만 읽는다
    expression: word(
      `(?<![년월달]\\s?)(\\d{1,2})일(?:${WEEKDAY_IN_PARENTHESES}|\\s${WEEKDAY_LETTER}|날에?|(?:에|엔)(?!\\s?(?:한|두|세|네|\\d|걸쳐))|${TIME_AHEAD})`,
    ),
    read: ([day, note, name], todayKey) =>
      findDateKeyOnWeekday(
        findNearestMonthlyDateKey(todayKey, Number(day)),
        findWeekday(note, name),
      ),
  },
  {
    expression: word(`(\\d{1,2})/(\\d{1,2})${WEEKDAY_NOTE}(${TIME_AHEAD})?에?`),
    read: ([month, day, note, name, timed], todayKey) =>
      findSlashDateKey(todayKey, {
        month: Number(month),
        day: Number(day),
        weekday: findWeekday(note, name),
        isTimed: timed != null,
      }),
  },
  {
    expression: word(`(\\d{1,2})\\.(\\d{1,2})\\.?${WEEKDAY_IN_PARENTHESES}`),
    read: ([month, day, note], todayKey) =>
      findDateKeyOnWeekday(
        findMonthDayDateKey(todayKey, { month: Number(month), day: Number(day) }),
        findWeekday(note),
      ),
  },
  {
    expression: word('(다음\\s?달|이번\\s?달)\\s?말일?에?|말일에?'),
    read: ([monthWord = ''], todayKey) =>
      getMonthEndDateKey(addMonthsToDateKey(todayKey, findMonthsAhead(monthWord) ?? 0)),
  },
];

const WEEKDAY_DATE_RULES: readonly WrittenDateRule[] = [
  {
    expression: word(
      `(다다음\\s?주|다담주|다음\\s?다음\\s?주|다음\\s?주|담주|차주|이번\\s?주|금주)\\s?${WEEKDAY_LETTER}${PARTICLE}`,
    ),
    read: ([weekWord = '', letter], todayKey) => {
      const weekday = findWeekday(letter);
      const weeksAhead = WEEKS_AHEAD_BY_WORD.get(weekWord.replaceAll(/\s/gu, ''));
      return weekday == null || weeksAhead == null
        ? null
        : calculateDateKeyInWeek(todayKey, { weekday, weeksAhead });
    },
  },
  {
    expression: word(`(?:(?:이번|(?:돌아|다가)?오는)\\s)?${WEEKDAY_LETTER}(?:날에?|${PARTICLE})`),
    isNearestWeekday: true,
    read: ([letter], todayKey) => {
      const weekday = findWeekday(letter);
      return weekday == null ? null : calculateNearestWeekdayDateKey(todayKey, weekday);
    },
  },
];

const DELAY_RULES: readonly WrittenDelayRule[] = [
  {
    expression: word(`(\\d{1,2}|${NUMBER_WORD})\\s?시간(?:\\s?(반|${MINUTES}))?\\s?${LATER}`),
    read: ([hours, minutes]) => toNumber(hours) * MINUTES_PER_HOUR + toMinute(minutes),
  },
  {
    expression: word(`(\\d{1,3}분|${SINO_MINUTES})\\s?${LATER}`),
    read: ([minutes]) => toMinute(minutes),
  },
];

const SPOKEN_TIME = timeWord(
  `(?:이따가?\\s?)?(?:(${PERIOD})\\s?)?(\\d{1,2}|${NUMBER_WORD})\\s?시(?!\\s바삐)(?:\\s?(반|${MINUTES}))?(?:쯤에?|경에?|부터|에|${OPEN_END})?`,
);
const DIGITAL_TIME = timeWord(
  `(이따가?\\s?)?(?:(${PERIOD})\\s?)?(\\d{1,2}):(\\d{2})(?:(쯤에?|경에?|에)|부터|${OPEN_END})?`,
);
const CLOCK_HOUR = `(?:(?:${PERIOD})\\s?)?(?:\\d{1,2}|${NUMBER_WORD})\\s?시(?:\\s?(?:반|${MINUTES}))?`;
const TIME_SPAN = new RegExp(
  `(^|[\\s,])(${CLOCK_HOUR}\\s?(?:부터|에서)\\s?${CLOCK_HOUR}\\s?(?:까지|사이에?))(?=[\\s,.!?]|$)`,
  'u',
);
// 이름으로도 쓰는 말이라 때를 나타내는 조사가 붙었을 때만 본다("크리스마스 선물 사기"는 언제인지 쓴 글이 아니다)
const VAGUE_DAY = new RegExp(
  `(^|[\\s,])((?:${[
    '(?:지난|저번|이번|다음|다다음|다음\\s?다음)\\s?(?:주말?|달)|다?담주|다?담달',
    '(?:작|올|내|내후|후)년|올해|\\d{4}년',
    '\\d{1,2}월(?:\\s?(?:초|중순|말))?|[월연]\\s?[초말]',
    '주말|주중|평일',
    '(?:크리스마스|성탄절|추석|설날?|구정|신정|명절|연휴|어린이날|어버이날|스승의\\s?날|삼일절|현충일|광복절|개천절|한글날|[가-힣]+데이)(?:\\s?(?:이브|전날|당일))?',
  ].join('|')})(?:에는?|엔|까지|부터|쯤에?|중에|안에))(?=[\\s,.!?]|$)`,
  'u',
);
const NOON = timeWord('(?:낮\\s?)?정오에?');
// 오전·낮은 빼고 읽어도 시각이 맞고, 아침·저녁은 식사일 수 있어 `dayPartHints`가 제목에 남긴 채 읽는다
const SEPARATE_PERIOD = '밤|새벽|오후';
const SEPARATE_PERIODS = {
  // "내일 오후 반차 10시 회의"·"내일 밤 까기"의 때는 할 일의 이름이다
  afterDay: new RegExp(
    `^(\\s?)((${SEPARATE_PERIOD})(?:에는|에|엔)?)(?=[\\s,]|$)(?!\\s(?:반차|근무|출근|배송|까기|굽기|줍기|따기|삶기))`,
    'u',
  ),
  withParticle: new RegExp(`(^|[\\s,])((${SEPARATE_PERIOD})(?:에는|에|엔))(?=[\\s,]|$)`, 'u'),
};

function findMeridiem(period: string | undefined, hour: number): TitleMeridiem | null {
  if (period == null) {
    return null;
  }
  if (period === '밤') {
    return getNightMeridiem(hour);
  }
  if (period === '낮') {
    return getDaytimeMeridiem(hour);
  }
  return MORNING_PERIODS.has(period) ? 'AM' : 'PM';
}

function findNightPart(period: string | undefined): TitleNightPart | null {
  return NIGHT_PART_BY_PERIOD.get(period ?? '') ?? null;
}

interface PeriodReading {
  /** 시각 바로 앞에 붙여 쓴 때 */
  attachedPeriod: string | undefined;
  dayWord: TitleWord | null;
  hour: number;
  hourText: string;
}

/** 시각에 붙여 쓴 때가 먼저고, 없으면 떨어뜨려 쓴 때다 */
function readPeriod(
  title: string,
  { attachedPeriod, dayWord, hour, hourText }: PeriodReading,
): Pick<SpokenTime, 'meridiem' | 'nightPart' | 'periodWord'> {
  const periodWord =
    attachedPeriod == null ? findSeparatePeriod(title, dayWord, SEPARATE_PERIODS) : null;
  const period = attachedPeriod ?? periodWord?.groups[0];
  return {
    meridiem: findTimeMeridiem({
      written: findMeridiem(period, hour),
      isTwentyFourHour: isTwentyFourHourText(hourText),
    }),
    nightPart: findNightPart(period),
    periodWord,
  };
}

function findDigitalTime(title: string, dayWord: TitleWord | null): SpokenTime | null {
  const found = findTitleWord(title, DIGITAL_TIME);
  if (found == null) {
    return null;
  }
  const [later, period, hourText = '', minuteText = '', particle] = found.groups;
  const isMarkedAsTime = later != null || period != null || particle != null;
  if (!isMarkedAsTime && !isClockNotation(title, found, { hourText, minuteText, dayWord })) {
    return null;
  }
  const hour = Number(hourText);
  return {
    word: found,
    hour,
    minute: Number(minuteText),
    ...readPeriod(title, { attachedPeriod: period, dayWord, hour, hourText }),
  };
}

function findSpokenTime(title: string, dayWord: TitleWord | null): SpokenTime | null {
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
  const found = findTitleWord(title, SPOKEN_TIME);
  if (found == null) {
    return findAmPmTime(title) ?? findDigitalTime(title, dayWord);
  }
  const [period, hourText = '', minuteText] = found.groups;
  const hour = toNumber(hourText);
  return {
    word: found,
    hour,
    minute: toMinute(minuteText),
    ...readPeriod(title, { attachedPeriod: period, dayWord, hour, hourText }),
  };
}

const KOREAN_TITLE_GRAMMAR: TitleGrammar = {
  repeatRules: REPEAT_RULES,
  dateRules: [...RELATIVE_DATE_RULES, ...CALENDAR_DATE_RULES, ...WEEKDAY_DATE_RULES],
  delayRules: DELAY_RULES,
  findSpokenTime,
  isLeftAsWritten: (rest) => LEFT_AS_WRITTEN.test(rest),
  isDateLeftUnread: (title) => UNREAD_DATE.test(title),
  neighborDates: NEIGHBOR_DATES,
  timeRange: TIME_RANGE,
  timeSpan: TIME_SPAN,
  spanJoin: /^\s*(?:부터|에서|[~-])\s*$/u,
  vagueDay: VAGUE_DAY,
  dayPartHints: {
    morning: /(^|\s)(아침|새벽|기상|조식|모닝)/u,
    evening: /(^|\s)(저녁|밤|퇴근|회식|야식|석식|술)/u,
  },
};

export function getKoreanTitleGrammar(): TitleGrammar {
  return KOREAN_TITLE_GRAMMAR;
}

const SYLLABLE_START = 0xac_00;
const SYLLABLE_END = 0xd7_a3;
const FINALS_PER_VOWEL = 28;
// "3시에"·"3시부터"를 쓰는 사이 조사의 첫소리가 앞 글자의 받침이 된다("3싱"·"3십"). ㅂ과 ㅇ의 받침 차례다
const PARTICLE_FINALS = new Set([17, 21]);

// 때나 날짜 뒤의 시각에는 할 일을 붙여 쓰기도 해 어떤 받침이든 다음 낱말의 첫소리다("오후 3싳")
const TIME_WITH_GLUED_TODO = new RegExp(
  `(?:${PERIOD}|오늘|내일|낼|모레|글피|일|욜)\\s?\\d{1,2}시$`,
  'u',
);
// "내일은"의 "으", "화요일"의 "요", "3시부터"의 "부", "월수금"의 "그"처럼 아직 뜻이 없는 글자다. "3p"는 "3pm"을 쓰는 중이다
const MEANINGLESS_ENDING = /(?:요?[이워모그]|[으요쯔겨]|(?<=[시분반])부)$|(?<=\d)\s?[ap]\.?$/iu;

/** 받침을 뗀 글. 받침이 다음 글자의 첫소리일 수 있을 때만 준다 */
function findTextBeforeFinal(title: string): string | null {
  const code = title.codePointAt(title.length - 1) ?? 0;
  if (code < SYLLABLE_START || SYLLABLE_END < code) {
    return null;
  }
  const final = (code - SYLLABLE_START) % FINALS_PER_VOWEL;
  if (final === 0) {
    return null;
  }
  const text = title.slice(0, -1) + String.fromCodePoint(code - final);
  // "매주 화목"을 쓰는 사이 "홤"이 된다
  const isNextLetterStarted =
    PARTICLE_FINALS.has(final) ||
    [/[화수토]$/u, TIME_WITH_GLUED_TODO, MEANINGLESS_ENDING].some((ending) => ending.test(text));
  return isNextLetterStarted ? text : null;
}

/** 조합하는 중인 마지막 글자. 다음 낱말의 첫소리이거나 아직 다 쓰지 않은 조사·요일이다 */
export function findKoreanTextBeforeUnfinishedWord(title: string): TextBeforeUnfinishedWord | null {
  if (/[ㄱ-ㅎ]$/u.test(title)) {
    return { text: title.slice(0, -1), isPartOfLastWord: false };
  }
  const text = (findTextBeforeFinal(title) ?? title).replace(MEANINGLESS_ENDING, '');
  return text === title ? null : { text, isPartOfLastWord: true };
}
