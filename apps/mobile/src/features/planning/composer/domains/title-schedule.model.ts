import { timeOfDaySchema } from '@aido/api/common';
import {
  type TodoRepeat,
  TodoRepeatPolicy,
  todoRepeatSchema,
} from '@src/features/planning/todo/domains/todo-repeat.model';
import {
  type TodoSchedule,
  TodoSchedulePolicy,
} from '@src/features/planning/todo/domains/todo-schedule.model';
import { MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import { addDaysToDateKey, type DateKey, dateKeyFieldSchema } from '@src/shared/date/date-key';
import { timeOfDayToHHmm, toTimeOfDay } from '@src/shared/date/time-of-day';
import { isNotNil, sortBy, uniqBy } from 'es-toolkit';
import { z } from 'zod';

import {
  findEnglishTextBeforeUnfinishedWord,
  findEnglishWrittenSchedule,
} from './title-schedule-en.model';
import type { TextBeforeUnfinishedWord, TitleWord } from './title-schedule-grammar.model';
import {
  findJapaneseTextBeforeUnfinishedWord,
  findJapaneseWrittenSchedule,
} from './title-schedule-ja.model';
import {
  findKoreanTextBeforeUnfinishedWord,
  findKoreanWrittenSchedule,
} from './title-schedule-ko.model';
import type { TitleScheduleClock, WrittenSchedule } from './written-schedule.model';

/** 제목에서 읽은 일정. 글에 쓰지 않은 칸은 null이고 직접 고른 값이 그대로 남는다 */
export const titleScheduleSchema = z.object({
  /** 읽은 글을 뺀 제목. 날짜만 썼으면 쓴 글 그대로다 */
  title: z.string(),
  startDate: dateKeyFieldSchema.nullable(),
  scheduledTime: timeOfDaySchema.nullable(),
  repeat: todoRepeatSchema.nullable(),
  /** 제목에서 읽은 글의 자리 */
  spans: z.array(z.object({ start: z.int(), end: z.int(), text: z.string() })),
});
export type TitleSchedule = z.infer<typeof titleScheduleSchema>;

interface TitleScheduleReading {
  todayKey: DateKey;
  /** 지금의 벽시계(HH:mm). "3시"의 오전·오후와 "2시간 뒤"를 정한다 */
  nowTime: string;
  /** 글에 날짜가 없을 때 할 일이 놓이는 날 */
  startDate: DateKey;
  /** 직접 고른 값이 있어 더는 읽지 않는 글 */
  ignoredTexts: readonly string[];
}

interface TitleLanguage {
  find: (title: string, clock: TitleScheduleClock) => WrittenSchedule | null;
  findTextBeforeUnfinishedWord: (title: string) => TextBeforeUnfinishedWord | null;
}

const ENGLISH: TitleLanguage = {
  find: findEnglishWrittenSchedule,
  findTextBeforeUnfinishedWord: findEnglishTextBeforeUnfinishedWord,
};
// 앱 언어와 다른 말로도 제목을 쓴다. 쓴 글자로 언어를 고르고, 언어를 더하면 규칙 파일 하나와 이 표 한 줄이 는다
const LANGUAGES_BY_SCRIPT = [
  {
    script: /[ㄱ-ㅎㅏ-ㅣ가-힣]/u,
    language: {
      find: findKoreanWrittenSchedule,
      findTextBeforeUnfinishedWord: findKoreanTextBeforeUnfinishedWord,
    },
  },
  {
    script: /[ぁ-ヿ々一-鿿]/u,
    language: {
      find: findJapaneseWrittenSchedule,
      findTextBeforeUnfinishedWord: findJapaneseTextBeforeUnfinishedWord,
    },
  },
] satisfies { script: RegExp; language: TitleLanguage }[];

function getLanguage(title: string): TitleLanguage {
  return LANGUAGES_BY_SCRIPT.find(({ script }) => script.test(title))?.language ?? ENGLISH;
}

function countWrittenFields(written: WrittenSchedule | null): number {
  return [written?.repeat, written?.date, written?.time].filter(isNotNil).length;
}

function withLastWordExtended(written: WrittenSchedule, title: string, textEnd: number) {
  const extend = <T extends { word: TitleWord }>(field: T | null): T | null =>
    field?.word.end === textEnd ? { ...field, word: { ...field.word, end: title.length } } : field;
  return {
    repeat: extend(written.repeat),
    date: extend(written.date),
    time: extend(written.time),
  };
}

interface ReadSchedule {
  written: WrittenSchedule;
  /** 읽은 글. 마지막 낱말을 쓰는 중이면 그 앞까지다 */
  readText: string;
}

/**
 * 글자를 치는 순간마다 부른다. 마지막 낱말을 쓰는 중이라 읽던 것이 사라지면 그 앞까지로 읽어,
 * 칩과 형광펜이 꺼졌다 켜지지 않는다("내일 3시" → "내일 3싱" → "내일 3시에")
 */
function findScheduleWhileTyping(title: string, clock: TitleScheduleClock): ReadSchedule | null {
  const { find, findTextBeforeUnfinishedWord } = getLanguage(title);
  const written = find(title, clock);
  const unfinished = findTextBeforeUnfinishedWord(title);
  const before = unfinished == null ? null : find(unfinished.text, clock);
  if (
    unfinished != null &&
    before != null &&
    countWrittenFields(before) > countWrittenFields(written)
  ) {
    return {
      written: unfinished.isPartOfLastWord
        ? withLastWordExtended(before, title, unfinished.text.length)
        : before,
      readText: unfinished.text,
    };
  }
  return written == null ? null : { written, readText: title };
}

const FULL_WIDTH_OFFSET = 0xfe_e0;

// 일본어 자판은 "１５：００"처럼 전각으로 친다. 글자 수가 같아 읽은 글의 자리는 그대로다
function toHalfWidthDigits(title: string): string {
  return title.replaceAll(/[０-９：／]/gu, (letter) =>
    String.fromCodePoint((letter.codePointAt(0) ?? 0) - FULL_WIDTH_OFFSET),
  );
}

// 자리를 지켜야 읽은 글의 위치가 원래 제목과 맞는다
const IGNORED_TEXT_FILLER = '□';

function hideIgnoredTexts(title: string, ignoredTexts: readonly string[]): string {
  return ignoredTexts.reduce(
    (hidden, text) => hidden.replace(text, IGNORED_TEXT_FILLER.repeat(text.length)),
    title,
  );
}

function getWrittenWords({ repeat, date, time }: WrittenSchedule): TitleWord[] {
  const words = [repeat?.word, date?.word, time?.word].flatMap((word) =>
    word == null ? [] : [word],
  );
  return sortBy(
    uniqBy(words, (word) => word.start),
    [(word) => word.start],
  );
}

function removeWords(title: string, words: readonly TitleWord[]): string {
  const kept = words.reduce(
    (state, word) => ({ text: state.text + title.slice(state.end, word.start), end: word.end }),
    { text: '', end: 0 },
  );
  const tail = title.slice(kept.end);
  // "会議は明日"·"마감: 내일"에서 끝의 날짜를 빼면 조사나 쌍점만 홀로 남는다
  const head = tail.trim() === '' ? kept.text.replace(/[は:：][\s、]*$/u, '') : kept.text;
  return (head + tail)
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/\s([,.!?])/gu, '$1')
    .replaceAll(/^[\s,、]+|[\s,、]+$/gu, '');
}

// 격주도 가장 가까운 그 요일에 시작한다. 격주의 기준 주는 시작일이 속한 주다
function withEveryWeek(repeat: TodoRepeat): TodoRepeat {
  return repeat.frequency === 'WEEKLY' ? { ...repeat, interval: 1 } : repeat;
}

function findStartDate({ repeat, date, time }: WrittenSchedule, todayKey: DateKey): DateKey | null {
  if (repeat != null) {
    return TodoRepeatPolicy.findFirstRepeatOccurrenceDateKey(
      withEveryWeek(repeat.repeat),
      todayKey,
    );
  }
  if (date != null) {
    return date.dateKey;
  }
  return time?.isNextDay === true ? addDaysToDateKey(todayKey, 1) : null;
}

function toHHmm(minutes: number): string {
  return timeOfDayToHHmm({
    hour: Math.floor(minutes / MINUTES_PER_HOUR),
    minute: minutes % MINUTES_PER_HOUR,
  });
}

// 뒤에 무슨 말을 쓰느냐에 따라 이름이 되는 날("Monday" 뒤의 "meeting")은 할 일을 쓸 때까지 기다린다
function isReadBeforeAnyWord({ written, readText }: ReadSchedule, clock: TitleScheduleClock) {
  const followed = getLanguage(readText).find(`${readText} ${IGNORED_TEXT_FILLER}`, clock);
  return countWrittenFields(followed) === countWrittenFields(written);
}

/**
 * 제목에 쓴 날짜·시각·반복을 읽는다("내일 3시 회의", "매주 월요일 운동"). 애매한 글은 읽지 않는다.
 * 할 일을 아직 안 쓴 제목("내일 오후 3시")도 바로 읽고, 그때 제목은 쓴 글 그대로다.
 * 규칙은 언어별 파일에 있고 AI를 쓰지 않는다
 */
export function findTitleSchedule(
  title: string,
  { todayKey, nowTime, startDate, ignoredTexts }: TitleScheduleReading,
): TitleSchedule | null {
  const now = toTimeOfDay(nowTime);
  const clock = {
    todayKey,
    nowMinutes: now.hour * MINUTES_PER_HOUR + now.minute,
    startDate,
  };
  const read = findScheduleWhileTyping(
    toHalfWidthDigits(hideIgnoredTexts(title, ignoredTexts)),
    clock,
  );
  if (read == null) {
    return null;
  }
  const { written } = read;
  const words = getWrittenWords(written);
  const restTitle = removeWords(title, words);
  if (words.length === 0 || (restTitle === '' && !isReadBeforeAnyWord(read, clock))) {
    return null;
  }
  return {
    title: restTitle === '' ? title.trim() : restTitle,
    startDate: findStartDate(written, todayKey),
    scheduledTime: written.time == null ? null : toHHmm(written.time.minutes),
    repeat: written.repeat?.repeat ?? null,
    spans: words.map(({ start, end }) => ({ start, end, text: title.slice(start, end) })),
  };
}

// 복제한 할 일은 날짜·시각을 값으로 가져온다. 제목에 남은 날짜 글을 다시 읽지 않게 미리 찾아 둔다. 어느 글이 읽히는지는 시각과 상관없다
export function findWrittenScheduleTexts(title: string, todayKey: DateKey): string[] {
  const titleSchedule = findTitleSchedule(title, {
    todayKey,
    nowTime: '00:00',
    startDate: todayKey,
    ignoredTexts: [],
  });
  return titleSchedule?.spans.map((span) => span.text) ?? [];
}

export const TitleSchedulePolicy = {
  // 글로 쓴 칸만 바꾼다. 쓰지 않은 칸은 직접 고른 값 그대로다
  getTodoSchedule(titleSchedule: TitleSchedule, chosen: TodoSchedule): TodoSchedule {
    const startDate = titleSchedule.startDate ?? chosen.startDate;
    const dated =
      titleSchedule.repeat == null
        ? TodoSchedulePolicy.withStartDate(chosen, startDate, { isSeriesOccurrence: false })
        : TodoSchedulePolicy.withRepeat(chosen, { startDate, repeat: titleSchedule.repeat });
    return titleSchedule.scheduledTime == null
      ? dated
      : { ...dated, scheduledTime: titleSchedule.scheduledTime, isAllDay: false };
  },

  getWrittenTexts(titleSchedule: TitleSchedule): string[] {
    return titleSchedule.spans.map((span) => span.text);
  },
};
