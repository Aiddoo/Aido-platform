import '@src/shared/i18n/init';
import type { DateFormatContext } from '@src/shared/date/format/date-format';
import { i18n } from '@src/shared/i18n';
import { createDateKey } from '@src/testing/date-key';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import {
  formatTodoDaySummary,
  getTodoDaySummary,
  getYarnProgress,
  type TodoDaySummary,
} from './todo-day-summary.view-model';

const TODAY = createDateKey('2026-12-26');
const TOMORROW = createDateKey('2026-12-27');

/** 할 일 넷 가운데 끝낸 수만 다르다 */
function createCompletion(completedTodos: number) {
  return createDailyCompletion({
    date: TODAY,
    categoryBreakdown: [createCategoryCompletion({ totalTodos: 4, completedTodos })],
  });
}

describe('getTodoDaySummary', () => {
  it.each<{ name: string; reading: Parameters<typeof getTodoDaySummary>[0]; expected: object }>([
    {
      name: '아직 받지 못했으면 0이라고 하지 않는다',
      reading: { completion: null, isLoaded: false },
      expected: { status: 'unknown' },
    },
    {
      name: '받은 달에 그날이 없으면 할 일이 없는 날이다',
      reading: { completion: null, isLoaded: true },
      expected: { status: 'empty' },
    },
    {
      name: '하나라도 남았으면 남은 수를 센다',
      reading: {
        completion: createCompletion(3),
        isLoaded: true,
      },
      expected: { status: 'remaining', remainingCount: 1 },
    },
    {
      name: '모두 끝냈으면 다 한 날이다',
      reading: {
        completion: createCompletion(4),
        isLoaded: true,
      },
      expected: { status: 'complete' },
    },
  ])('$name', ({ reading, expected }) => {
    // When
    const summary = getTodoDaySummary(reading);

    // Then
    expect(summary).toEqual(expected);
  });
});

describe('getYarnProgress', () => {
  it.each([
    {
      name: '아직 받지 못했으면 실을 그리지 않는다',
      reading: { completion: null, isLoaded: false },
      expected: null,
    },
    {
      name: '할 일이 없는 날은 감지 않은 공만 있다',
      reading: { completion: null, isLoaded: true },
      expected: { completedCount: 0, remainingCount: 0, woundRate: 0 },
    },
    {
      name: '넷 가운데 하나를 끝내면 반의반을 감고 셋이 풀려 있다',
      reading: { completion: createCompletion(1), isLoaded: true },
      expected: { completedCount: 1, remainingCount: 3, woundRate: 0.25 },
    },
    {
      name: '모두 끝내면 끝까지 감는다',
      reading: { completion: createCompletion(4), isLoaded: true },
      expected: { completedCount: 4, remainingCount: 0, woundRate: 1 },
    },
  ])('$name', ({ reading, expected }) => {
    // When
    const progress = getYarnProgress(reading);

    // Then
    expect(progress).toEqual(expected);
  });
});

describe('formatTodoDaySummary', () => {
  const KO: DateFormatContext = { locale: 'ko-KR', timezone: 'Asia/Seoul' };
  const EN: DateFormatContext = { locale: 'en-US', timezone: 'Asia/Seoul' };
  const remaining = (remainingCount: number): TodoDaySummary => ({
    status: 'remaining',
    remainingCount,
  });

  afterEach(async () => {
    await i18n.changeLanguage('ko');
  });

  it.each([
    { summary: remaining(2), date: TODAY, ko: '남은 할 일 2개', en: '2 to-dos left' },
    { summary: remaining(1), date: TODAY, ko: '남은 할 일 1개', en: '1 to-do left' },
    // 화면에는 "999+"로 줄여도 읽어 주는 말은 정확한 수다
    { summary: remaining(1204), date: TODAY, ko: '남은 할 일 1204개', en: '1204 to-dos left' },
    { summary: remaining(2), date: TOMORROW, ko: '남은 할 일 2개', en: '2 to-dos left' },
    { summary: { status: 'complete' }, date: TODAY, ko: '오늘 다 했어요', en: 'All done today' },
    {
      summary: { status: 'complete' },
      date: TOMORROW,
      ko: '12월 27일 다 했어요',
      en: 'All done on Dec 27',
    },
    { summary: { status: 'empty' }, date: TODAY, ko: '비어 있어요', en: 'Nothing planned' },
    { summary: { status: 'unknown' }, date: TODAY, ko: null, en: null },
  ] satisfies { summary: TodoDaySummary; date: string; ko: string | null; en: string | null }[])(
    '$summary.status $date → $ko',
    async ({ summary, date, ko, en }) => {
      // When
      const korean = formatTodoDaySummary(summary, { date, todayKey: TODAY, dateFormat: KO });
      await i18n.changeLanguage('en');
      const english = formatTodoDaySummary(summary, { date, todayKey: TODAY, dateFormat: EN });

      // Then
      expect(korean).toBe(ko);
      expect(english).toBe(en);
    },
  );
});
