import { timeOfDaySchema } from '@aido/api/common';
import type { SupportedLocale } from '@aido/api/vocabulary';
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
import { sortBy, uniqBy } from 'es-toolkit';
import { z } from 'zod';

import { findEnglishWrittenSchedule } from './title-schedule-en.model';
import type {
  TitleScheduleClock,
  TitleWord,
  WrittenSchedule,
} from './title-schedule-grammar.model';
import { findKoreanWrittenSchedule } from './title-schedule-ko.model';

/** 제목에서 읽은 일정. 글에 쓰지 않은 칸은 null이고 직접 고른 값이 그대로 남는다 */
export const titleScheduleSchema = z.object({
  /** 읽은 글을 뺀 제목 */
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
  language: SupportedLocale;
  /** 직접 고른 값이 있어 더는 읽지 않는 글 */
  ignoredTexts: readonly string[];
}

// 언어를 더하면 규칙 파일 하나와 이 표 한 줄이 는다
const WRITTEN_SCHEDULE_FINDERS = {
  ko: findKoreanWrittenSchedule,
  en: findEnglishWrittenSchedule,
} satisfies Record<
  SupportedLocale,
  (title: string, clock: TitleScheduleClock) => WrittenSchedule | null
>;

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
  return (kept.text + title.slice(kept.end))
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/\s([,.!?])/gu, '$1')
    .replaceAll(/^[\s,]+|[\s,]+$/gu, '');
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

/**
 * 제목에 쓴 날짜·시각·반복을 읽는다("내일 3시 회의", "매주 월요일 운동"). 애매한 글과 날짜만 쓴 제목은 읽지 않는다.
 * 규칙은 언어별 파일에 있고 AI를 쓰지 않는다
 */
export function findTitleSchedule(
  title: string,
  { todayKey, nowTime, startDate, language, ignoredTexts }: TitleScheduleReading,
): TitleSchedule | null {
  const now = toTimeOfDay(nowTime);
  const written = WRITTEN_SCHEDULE_FINDERS[language](hideIgnoredTexts(title, ignoredTexts), {
    todayKey,
    nowMinutes: now.hour * MINUTES_PER_HOUR + now.minute,
    startDate,
  });
  if (written == null) {
    return null;
  }
  const words = getWrittenWords(written);
  const restTitle = removeWords(title, words);
  if (words.length === 0 || restTitle === '') {
    return null;
  }
  return {
    title: restTitle,
    startDate: findStartDate(written, todayKey),
    scheduledTime: written.time == null ? null : toHHmm(written.time.minutes),
    repeat: written.repeat?.repeat ?? null,
    spans: words.map(({ start, end, text }) => ({ start, end, text })),
  };
}

// 복제한 할 일은 날짜·시각을 값으로 가져온다. 제목에 남은 날짜 글을 다시 읽지 않게 미리 찾아 둔다. 어느 글이 읽히는지는 시각과 상관없다
export function findWrittenScheduleTexts(
  title: string,
  { todayKey, language }: { todayKey: DateKey; language: SupportedLocale },
): string[] {
  const titleSchedule = findTitleSchedule(title, {
    todayKey,
    nowTime: '00:00',
    startDate: todayKey,
    language,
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
