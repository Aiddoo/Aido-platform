import '@src/shared/i18n/init';
import { createDateKey } from '@src/testing/date-key';

import {
  type TodoRepeat,
  type TodoRepeatEnd,
  TodoRepeatPolicy,
} from '../domains/todo-repeat.model';
import {
  findCustomRepeatSummary,
  formatRepeatSentence,
  getRepeatEndOptions,
  getRepeatPresetRow,
  getRepeatPreviewDayCount,
  getRepeatPreviewLine,
} from './todo-repeat-picker.view-model';

const KOREAN = { locale: 'ko-KR', timezone: 'Asia/Seoul' } as const;
const THURSDAY = createDateKey('2026-11-05');
const NEVER = { type: 'NEVER' } as const;

const weekly = (weekdays: ('MON' | 'WED' | 'THU' | 'FRI')[]): TodoRepeat => ({
  frequency: 'WEEKLY',
  interval: 1,
  weekdays,
  end: NEVER,
});
const monthly = (monthDay: number): TodoRepeat => ({ frequency: 'MONTHLY', monthDay, end: NEVER });

describe('getRepeatPresetRow', () => {
  it('고르지 않은 줄은 시작일의 요일과 날짜로 적는다', () => {
    // When
    const rows = (['WEEKLY', 'MONTHLY'] as const).map((preset) =>
      getRepeatPresetRow(preset, { repeat: null, startDate: THURSDAY }, 'ko'),
    );

    // Then
    expect(rows.map(({ label, isSelected }) => ({ label, isSelected }))).toEqual([
      { label: '매주 목요일', isSelected: false },
      { label: '매월 5일', isSelected: false },
    ]);
  });

  it('고른 줄은 시작일이 아니라 지금 규칙을 적고, 눌러도 같은 규칙이다', () => {
    // Given
    const repeat = weekly(['MON']);

    // When
    const row = getRepeatPresetRow('WEEKLY', { repeat, startDate: THURSDAY }, 'ko');

    // Then
    expect(row).toMatchObject({ label: '매주 월요일', isSelected: true });
    expect(row.repeat).toBe(repeat);
  });

  it.each([
    { monthDay: 28, hint: null },
    { monthDay: 29, hint: '없는 달은 마지막 날' },
  ])('매월 $monthDay일의 덧붙인 말은 $hint다', ({ monthDay, hint }) => {
    // When
    const row = getRepeatPresetRow(
      'MONTHLY',
      { repeat: monthly(monthDay), startDate: THURSDAY },
      'ko',
    );

    // Then
    expect(row.hint).toBe(hint);
  });
});

describe('findCustomRepeatSummary', () => {
  it.each<{ name: string; repeat: TodoRepeat | null; expected: string | null }>([
    { name: '반복하지 않으면 없다', repeat: null, expected: null },
    { name: '목록에 있는 규칙이면 없다', repeat: weekly(['THU']), expected: null },
    { name: '요일이 여럿이면 적는다', repeat: weekly(['MON', 'THU']), expected: '매주 월·목' },
    {
      name: '끝이 있으면 목록에 있는 주기라도 적는다',
      repeat: { frequency: 'DAILY', end: { type: 'COUNT', count: 10 } },
      expected: '매일 · 10번',
    },
  ])('$name', ({ repeat, expected }) => {
    // When
    const summary = findCustomRepeatSummary(repeat, THURSDAY, KOREAN);

    // Then
    expect(summary).toBe(expected);
  });
});

describe('formatRepeatSentence', () => {
  const sentence = (repeat: TodoRepeat | null, language: string) =>
    formatRepeatSentence(
      repeat,
      repeat == null ? null : TodoRepeatPolicy.getPreview(repeat, THURSDAY, 5),
      language,
    );

  it.each<{ repeat: TodoRepeat | null; ko: string; en: string }>([
    { repeat: null, ko: '무슨 요일에 반복할까요?', en: 'Which days?' },
    { repeat: { frequency: 'DAILY', end: NEVER }, ko: '매일 반복해요', en: 'Every day' },
    {
      repeat: weekly(['MON', 'WED', 'FRI']),
      ko: '매주 월·수·금에 반복해요',
      en: 'Every Mon, Wed, Fri',
    },
    {
      repeat: { frequency: 'WEEKLY', interval: 2, weekdays: ['TUE'], end: NEVER },
      ko: '2주마다 화에 반복해요',
      en: 'Every 2 weeks on Tue',
    },
    { repeat: monthly(31), ko: '매월 31일에 반복해요', en: 'Monthly on day 31' },
    {
      repeat: {
        ...weekly(['MON']),
        end: { type: 'UNTIL', date: createDateKey('2026-11-08') },
      },
      ko: '기간 안에 반복되는 날이 없어요',
      en: 'No repeating days in this period',
    },
  ])('$ko / $en', ({ repeat, ko, en }) => {
    // When
    const sentences = [sentence(repeat, 'ko'), sentence(repeat, 'en')];

    // Then
    expect(sentences).toEqual([ko, en]);
  });
});

describe('getRepeatEndOptions', () => {
  const TODAY = createDateKey('2026-11-10');

  it.each<{ name: string; end: TodoRepeatEnd; startDate: string; expected: object }>([
    {
      name: '끝나는 날이 없으면 고른 날도 없고 시작일부터 고른다',
      end: NEVER,
      startDate: '2026-11-20',
      expected: {
        minimum: '2026-11-20',
        isForever: true,
        date: null,
      },
    },
    {
      name: '지난 회차에서 열면 오늘부터 고를 수 있다',
      end: NEVER,
      startDate: '2026-11-09',
      expected: {
        minimum: '2026-11-10',
        isForever: true,
        date: null,
      },
    },
    {
      name: '끝나는 날이 있으면 그날이다',
      end: { type: 'UNTIL', date: createDateKey('2027-01-25') },
      startDate: '2026-11-10',
      expected: {
        minimum: '2026-11-10',
        isForever: false,
        date: '2027-01-25',
      },
    },
  ])('$name', ({ end, startDate, expected }) => {
    // When
    const options = getRepeatEndOptions(end, {
      startDate: createDateKey(startDate),
      todayDateKey: TODAY,
    });

    // Then
    expect(options).toEqual(expected);
  });
});

describe('getRepeatPreviewDayCount', () => {
  it.each([
    { width: 320, ratio: 1, expected: 4 },
    { width: 331, ratio: 1, expected: 4 },
    { width: 332, ratio: 1, expected: 5 },
    { width: 390, ratio: 1.3, expected: 4 },
  ])('폭 $width에 글자 $ratio배면 $expected일을 보인다', ({ width, ratio, expected }) => {
    // When
    const dayCount = getRepeatPreviewDayCount(width, ratio);

    // Then
    expect(dayCount).toBe(expected);
  });
});

describe('getRepeatPreviewLine', () => {
  const line = (repeat: TodoRepeat, startDate = THURSDAY) =>
    getRepeatPreviewLine(
      TodoRepeatPolicy.getPreview(repeat, startDate, 5),
      { dayCount: 4, todayDateKey: THURSDAY },
      KOREAN,
    );
  const dailyTimes = (count: number): TodoRepeat => ({
    frequency: 'DAILY',
    end: { type: 'COUNT', count },
  });

  it('오늘은 말로, 달은 바뀔 때만 적고 끝이 없으면 실이 옅어지며 이어진다', () => {
    // When
    const { days, accessibilityLabel } = line({
      frequency: 'WEEKLY',
      interval: 2,
      weekdays: ['THU'],
      end: NEVER,
    });

    // Then
    expect(days.map(({ label }) => label)).toEqual(['오늘', '19일', '12월 3일', '17일']);
    expect(days.at(-1)).toMatchObject({ isLast: false, before: 'solid', after: 'fading' });
    expect(accessibilityLabel).toBe(
      '앞으로 11월 5일, 11월 19일, 12월 3일, 12월 17일, 그 뒤로도 계속',
    );
  });

  it.each([
    { count: 1, labels: ['오늘'], before: 'none' },
    { count: 4, labels: ['오늘', '내일', '7일', '8일'], before: 'solid' },
    { count: 5, labels: ['오늘', '내일', '7일', '9일'], before: 'dotted' },
  ])('$count번이면 마지막 자리는 끝나는 날이고 앞 실은 $before다', ({ count, labels, before }) => {
    // When
    const { days } = line(dailyTimes(count));

    // Then
    expect(days.map(({ label }) => label)).toEqual(labels);
    expect(days.at(-1)).toMatchObject({ isLast: true, before, after: 'none' });
  });

  it('매월 31일은 짧은 달의 말일을 그대로 보인다', () => {
    // When
    const { days } = line(monthly(31), createDateKey('2027-01-31'));

    // Then
    expect(days.map(({ label }) => label)).toEqual([
      '1월 31일',
      '2월 28일',
      '3월 31일',
      '4월 30일',
    ]);
  });
});
