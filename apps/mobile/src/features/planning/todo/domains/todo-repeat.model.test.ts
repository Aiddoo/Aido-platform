import { todoRepeatSchema as todoRepeatDtoSchema } from '@aido/api/contracts/todo/v1';
import { DAYS_OF_WEEK, WEEKDAYS, WEEKEND_DAYS } from '@aido/api/vocabulary';
import { createDateKey } from '@src/testing/date-key';
import { z } from 'zod';

import repeatLastOccurrenceCases from '../../../../../../../packages/api/test/fixtures/repeat-last-occurrence-cases.json';
import repeatOccurrenceCases from '../../../../../../../packages/api/test/fixtures/repeat-occurrence-cases.json';
import { toRepeat } from '../apis/todo-repeat.mapper';
import {
  createPresetRepeat,
  getWeeklyRepeatKind,
  type TodoRepeat,
  TodoRepeatPolicy,
  type RepeatPreview,
  todoRepeatSchema,
} from './todo-repeat.model';

/** 서버 RepeatRule도 같은 표를 읽는다. 두 구현이 어긋나면 어느 한쪽 테스트가 깨진다 */
const SHARED_OCCURRENCE_CASES = z
  .array(
    z.object({
      name: z.string(),
      startDate: z.iso.date(),
      repeat: todoRepeatDtoSchema,
      through: z.iso.date(),
      expected: z.array(z.iso.date()),
    }),
  )
  .parse(repeatOccurrenceCases);

/** 서버 RepeatRule이 같은 표로 끝까지 센 회차와 비교한다. 미리보기의 간격 점프 걷기를 지킨다 */
const SHARED_LAST_OCCURRENCE_CASES = z
  .array(
    z.object({
      name: z.string(),
      startDate: z.iso.date(),
      repeat: todoRepeatDtoSchema,
      expectedCount: z.int().positive(),
      expectedLast: z.iso.date(),
    }),
  )
  .parse(repeatLastOccurrenceCases);

const MONDAY = createDateKey('2026-11-02');
const WEDNESDAY = createDateKey('2026-11-04');
const MONDAY_TO_WEDNESDAY = { previousStartDate: MONDAY, nextStartDate: WEDNESDAY };

function createWeekly(overrides: Partial<Extract<TodoRepeat, { frequency: 'WEEKLY' }>> = {}) {
  return todoRepeatSchema.parse({
    frequency: 'WEEKLY',
    interval: 1,
    weekdays: ['MON'],
    end: { type: 'NEVER' },
    ...overrides,
  });
}

const DAILY: TodoRepeat = { frequency: 'DAILY', end: { type: 'NEVER' } };
const SIX_DAYS = DAYS_OF_WEEK.filter((day) => day !== 'SUN');

function createMonthly(monthDay: number) {
  return todoRepeatSchema.parse({ frequency: 'MONTHLY', monthDay, end: { type: 'NEVER' } });
}

const createDateKeys = (...dates: string[]) => dates.map((date) => createDateKey(date));

const withUntil = (repeat: TodoRepeat, date: string): TodoRepeat => ({
  ...repeat,
  end: { type: 'UNTIL', date: createDateKey(date) },
});

const withCount = (repeat: TodoRepeat, count: number): TodoRepeat => ({
  ...repeat,
  end: { type: 'COUNT', count },
});

describe('getWeeklyRepeatKind', () => {
  it.each([
    { name: '매주 7요일', interval: 1, weekdays: DAYS_OF_WEEK, expected: 'DAILY' },
    {
      name: '일요일을 뺀 매주 6요일',
      interval: 1,
      weekdays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      expected: 'WEEKLY',
    },
    { name: '격주 7요일', interval: 2, weekdays: DAYS_OF_WEEK, expected: 'BIWEEKLY' },
    { name: '매주 월~금', interval: 1, weekdays: WEEKDAYS, expected: 'WEEKDAYS' },
    { name: '매주 토·일', interval: 1, weekdays: WEEKEND_DAYS, expected: 'WEEKENDS' },
    { name: '순서가 다른 일·토', interval: 1, weekdays: ['SUN', 'SAT'], expected: 'WEEKENDS' },
    { name: '매주 토요일', interval: 1, weekdays: ['SAT'], expected: 'WEEKLY' },
  ] as const)('$name은 $expected로 읽는다', ({ interval, weekdays, expected }) => {
    // When
    const kind = getWeeklyRepeatKind({ interval, weekdays });

    // Then
    expect(kind).toBe(expected);
  });
});

describe('createPresetRepeat', () => {
  it.each([
    { preset: 'DAILY', startDate: '2026-11-05', expected: { frequency: 'DAILY' } },
    {
      preset: 'WEEKLY',
      startDate: '2026-11-08',
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: ['SUN'] },
    },
    {
      preset: 'WEEKDAYS',
      startDate: '2026-11-08',
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: [...WEEKDAYS] },
    },
    {
      preset: 'WEEKENDS',
      startDate: '2026-11-05',
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: [...WEEKEND_DAYS] },
    },
    {
      preset: 'MONTHLY',
      startDate: '2026-10-31',
      expected: { frequency: 'MONTHLY', monthDay: 31 },
    },
  ] as const)(
    '$startDate에 고른 $preset은 끝없이 반복하고 다시 열어도 같은 줄이다',
    ({ preset, startDate, expected }) => {
      // When
      const repeat = createPresetRepeat(preset, createDateKey(startDate));

      // Then
      expect(repeat).toEqual({ ...expected, end: { type: 'NEVER' } });
      expect(TodoRepeatPolicy.findRepeatPreset(repeat)).toBe(preset);
    },
  );
});

describe('TodoRepeatPolicy', () => {
  describe('getRepeatKind', () => {
    it.each<{ name: string; repeat: TodoRepeat; expected: string }>([
      {
        name: '매일은 매일',
        repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
        expected: 'DAILY',
      },
      { name: '매월은 매월', repeat: createMonthly(15), expected: 'MONTHLY' },
      {
        name: '매주 7요일은 매일',
        repeat: createWeekly({ weekdays: [...DAYS_OF_WEEK] }),
        expected: 'DAILY',
      },
    ])('$name로 읽는다', ({ repeat, expected }) => {
      // When
      const kind = TodoRepeatPolicy.getRepeatKind(repeat);

      // Then
      expect(kind).toBe(expected);
    });
  });

  describe('isEveryDay', () => {
    it.each<{ name: string; repeat: TodoRepeat; expected: boolean }>([
      { name: '매일', repeat: DAILY, expected: true },
      {
        name: '매주 7요일',
        repeat: createWeekly({ weekdays: [...DAYS_OF_WEEK] }),
        expected: true,
      },
      { name: '매주 6요일', repeat: createWeekly({ weekdays: SIX_DAYS }), expected: false },
      {
        name: '격주 7요일',
        repeat: createWeekly({ interval: 2, weekdays: [...DAYS_OF_WEEK] }),
        expected: false,
      },
    ])('$name은 매일인지: $expected', ({ repeat, expected }) => {
      // When
      const isEveryDay = TodoRepeatPolicy.isEveryDay(repeat);

      // Then
      expect(isEveryDay).toBe(expected);
    });
  });

  describe('findRepeatPreset', () => {
    it.each<{ name: string; repeat: TodoRepeat; expected: string | null }>([
      { name: '매일', repeat: DAILY, expected: 'DAILY' },
      {
        name: '매주 7요일',
        repeat: createWeekly({ weekdays: [...DAYS_OF_WEEK] }),
        expected: 'DAILY',
      },
      { name: '매주 하루', repeat: createWeekly(), expected: 'WEEKLY' },
      {
        name: '매주 이틀',
        repeat: createWeekly({ weekdays: ['MON', 'THU'] }),
        expected: null,
      },
      {
        name: '순서가 다른 주말',
        repeat: createWeekly({ weekdays: ['SUN', 'SAT'] }),
        expected: 'WEEKENDS',
      },
      { name: '격주 하루', repeat: createWeekly({ interval: 2 }), expected: null },
      { name: '매월', repeat: createMonthly(31), expected: 'MONTHLY' },
      { name: '날짜까지 매일', repeat: withUntil(DAILY, '2026-12-31'), expected: null },
      { name: '횟수까지 매주 하루', repeat: withCount(createWeekly(), 10), expected: null },
    ])('$name는 목록에서 $expected다', ({ repeat, expected }) => {
      // When
      const preset = TodoRepeatPolicy.findRepeatPreset(repeat);

      // Then
      expect(preset).toBe(expected);
    });
  });

  describe('withRepeatStartDate', () => {
    it('매월 n일은 새 시작일의 날짜를 따라간다', () => {
      // Given
      const repeat = createMonthly(15);

      // When
      const moved = TodoRepeatPolicy.withRepeatStartDate(repeat, {
        previousStartDate: createDateKey('2026-11-15'),
        nextStartDate: createDateKey('2026-12-31'),
      });

      // Then
      expect(moved).toMatchObject({ frequency: 'MONTHLY', monthDay: 31 });
    });

    it.each([
      { monthDay: 25, from: '2027-01-25', to: '2027-01-27', expected: 27 },
      { monthDay: 25, from: '2027-01-10', to: '2027-01-12', expected: 25 },
      { monthDay: 31, from: '2027-02-28', to: '2027-03-05', expected: 5 },
      { monthDay: 31, from: '2027-02-27', to: '2027-03-05', expected: 31 },
      { monthDay: 29, from: '2028-02-28', to: '2028-03-05', expected: 29 },
    ])(
      '매월 $monthDay일의 시작일을 $from에서 $to로 옮기면 매월 $expected일이다',
      ({ monthDay, from, to, expected }) => {
        // When
        const moved = TodoRepeatPolicy.withRepeatStartDate(createMonthly(monthDay), {
          previousStartDate: createDateKey(from),
          nextStartDate: createDateKey(to),
        });

        // Then
        expect(moved).toMatchObject({ frequency: 'MONTHLY', monthDay: expected });
      },
    );

    it('시작일 요일만 골랐다면 새 시작일 요일로 옮기고, 직접 고른 요일은 그대로 둔다', () => {
      // Given
      const byDefault = createWeekly({ weekdays: ['MON'] });
      const custom = createWeekly({ weekdays: ['MON', 'FRI'] });

      // When
      const movedDefault = TodoRepeatPolicy.withRepeatStartDate(byDefault, MONDAY_TO_WEDNESDAY);
      const movedCustom = TodoRepeatPolicy.withRepeatStartDate(custom, MONDAY_TO_WEDNESDAY);

      // Then
      expect(movedDefault).toMatchObject({ weekdays: ['WED'] });
      expect(movedCustom).toMatchObject({ weekdays: ['MON', 'FRI'] });
    });

    it('격주도 시작일 요일만 골랐다면 새 시작일 요일로 옮긴다', () => {
      // Given
      const repeat = createWeekly({ interval: 2, weekdays: ['MON'] });

      // When
      const moved = TodoRepeatPolicy.withRepeatStartDate(repeat, MONDAY_TO_WEDNESDAY);

      // Then
      expect(moved).toMatchObject({ interval: 2, weekdays: ['WED'] });
    });

    it('종료일이 새 시작일과 같은 날이면 그대로 둔다', () => {
      // Given
      const repeat = withUntil(createWeekly(), '2026-11-20');

      // When
      const moved = TodoRepeatPolicy.withRepeatStartDate(repeat, {
        previousStartDate: MONDAY,
        nextStartDate: createDateKey('2026-11-20'),
      });

      // Then
      expect(moved.end).toEqual(repeat.end);
    });

    it('새 시작일보다 앞선 종료일은 새 시작일로 미룬다', () => {
      // Given
      const repeat = withUntil(createWeekly(), '2026-11-10');

      // When
      const moved = TodoRepeatPolicy.withRepeatStartDate(repeat, {
        previousStartDate: MONDAY,
        nextStartDate: createDateKey('2026-11-20'),
      });

      // Then
      expect(moved.end).toEqual({ type: 'UNTIL', date: '2026-11-20' });
    });
  });

  describe('isRepeatMonthDayClamped', () => {
    it('29일부터는 짧은 달 말일 보정 안내 대상이다', () => {
      // Given
      const day28 = createMonthly(28);
      const day29 = createMonthly(29);

      // When
      const results = [day28, day29].map((repeat) =>
        TodoRepeatPolicy.isRepeatMonthDayClamped(repeat),
      );

      // Then
      expect(results).toEqual([false, true]);
    });
  });

  describe('findFirstRepeatOccurrenceDateKey', () => {
    it('시작일이 회차가 아니면 그 뒤 첫 회차다', () => {
      // Given
      const repeat = createWeekly({ weekdays: ['SAT', 'SUN'] });

      // When
      const first = TodoRepeatPolicy.findFirstRepeatOccurrenceDateKey(repeat, WEDNESDAY);

      // Then
      expect(first).toBe('2026-11-07');
    });

    it('종료일 안에 회차가 없으면 null이다', () => {
      // Given
      const repeat = withUntil(createWeekly({ weekdays: ['SAT'] }), '2026-11-06');

      // When
      const first = TodoRepeatPolicy.findFirstRepeatOccurrenceDateKey(repeat, WEDNESDAY);

      // Then
      expect(first).toBeNull();
    });
  });

  describe('getPreview', () => {
    it.each<{ name: string; repeat: TodoRepeat; expected: RepeatPreview }>([
      {
        name: '끝이 없으면 보일 만큼만 주고 마지막 날과 횟수가 없다',
        repeat: createWeekly({ weekdays: ['SAT', 'SUN'] }),
        expected: {
          dateKeys: createDateKeys('2026-11-07', '2026-11-08', '2026-11-14'),
          lastDateKey: null,
          count: null,
        },
      },
      {
        name: '보일 만큼보다 하나 많으면 마지막 날은 보이는 날 뒤다',
        repeat: withCount(createWeekly({ weekdays: ['WED'] }), 4),
        expected: {
          dateKeys: createDateKeys('2026-11-04', '2026-11-11', '2026-11-18'),
          lastDateKey: createDateKey('2026-11-25'),
          count: 4,
        },
      },
      {
        name: '보일 만큼과 같으면 마지막으로 보이는 날이 마지막 날이다',
        repeat: withCount(createWeekly({ weekdays: ['WED'] }), 3),
        expected: {
          dateKeys: createDateKeys('2026-11-04', '2026-11-11', '2026-11-18'),
          lastDateKey: createDateKey('2026-11-18'),
          count: 3,
        },
      },
      {
        name: '끝나는 날이 회차면 그날까지 센다',
        repeat: withUntil(createWeekly({ weekdays: ['WED'] }), '2026-11-11'),
        expected: {
          dateKeys: createDateKeys('2026-11-04', '2026-11-11'),
          lastDateKey: createDateKey('2026-11-11'),
          count: 2,
        },
      },
      {
        name: '끝나는 날 안에 회차가 없으면 비었다',
        repeat: withUntil(createWeekly({ weekdays: ['SAT'] }), '2026-11-06'),
        expected: { dateKeys: [], lastDateKey: null, count: 0 },
      },
    ])('$name', ({ repeat, expected }) => {
      // When
      const preview = TodoRepeatPolicy.getPreview(repeat, WEDNESDAY, 3);

      // Then
      expect(preview).toEqual(expected);
    });

    describe('서버와 같은 회차 표', () => {
      it.each(SHARED_OCCURRENCE_CASES)('$name', ({ startDate, repeat, through, expected }) => {
        // When
        const { dateKeys } = TodoRepeatPolicy.getPreview(
          toRepeat(repeat),
          createDateKey(startDate),
          expected.length + 1,
        );

        // Then
        expect(dateKeys.filter((dateKey) => dateKey <= through)).toEqual(expected);
      });
    });

    describe('서버와 같은 마지막 회차 표', () => {
      it.each(SHARED_LAST_OCCURRENCE_CASES)(
        '$name',
        ({ startDate, repeat, expectedCount, expectedLast }) => {
          // When
          const { count, lastDateKey } = TodoRepeatPolicy.getPreview(
            toRepeat(repeat),
            createDateKey(startDate),
            1,
          );

          // Then
          expect({ count, lastDateKey }).toEqual({
            count: expectedCount,
            lastDateKey: expectedLast,
          });
        },
      );
    });
  });

  describe('hasSameRepeat', () => {
    const everyDay = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
    const allDays = createWeekly({ weekdays: [...everyDay] });

    it.each([
      { name: '7요일 매주와 매일', repeat: allDays, other: DAILY, expected: true },
      {
        name: '요일 순서만 다른 매주',
        repeat: createWeekly({ weekdays: ['MON', 'THU'] }),
        other: createWeekly({ weekdays: ['THU', 'MON'] }),
        expected: true,
      },
      {
        name: '격주와 매주',
        repeat: createWeekly({ interval: 2 }),
        other: createWeekly(),
        expected: false,
      },
      {
        name: '7요일 격주와 매일',
        repeat: createWeekly({ interval: 2, weekdays: [...everyDay] }),
        other: DAILY,
        expected: false,
      },
      {
        name: '끝 횟수만 다른 매일',
        repeat: withCount(DAILY, 1),
        other: withCount(DAILY, 2),
        expected: false,
      },
      { name: '반복 없음 둘', repeat: null, other: null, expected: true },
      { name: '없던 반복을 만들기', repeat: null, other: DAILY, expected: false },
    ] satisfies {
      name: string;
      repeat: TodoRepeat | null;
      other: TodoRepeat | null;
      expected: boolean;
    }[])('$name는 같은 규칙인지: $expected', ({ repeat, other, expected }) => {
      // When
      const result = TodoRepeatPolicy.hasSameRepeat(repeat, other);

      // Then
      expect(result).toBe(expected);
    });
  });
});

describe('todoRepeatSchema', () => {
  it.each([
    { count: 0, isValid: false },
    { count: 1, isValid: true },
    { count: 365, isValid: true },
    { count: 366, isValid: false },
  ])('끝 횟수 $count번은 쓸 수 있는지: $isValid', ({ count, isValid }) => {
    // When
    const result = todoRepeatSchema.safeParse({
      frequency: 'DAILY',
      end: { type: 'COUNT', count },
    });

    // Then
    expect(result.success).toBe(isValid);
  });
});
