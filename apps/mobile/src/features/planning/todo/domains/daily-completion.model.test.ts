import { createTodoCategorySummary } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { addDaysToDateKey } from '@src/shared/date/date-key';
import { createDateKey } from '@src/testing/date-key';
import { z } from 'zod';

import dailyCompletionCases from '../../../../../../../packages/api/test/fixtures/daily-completion-cases.json';
import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import {
  categoryCompletionSchema,
  DailyCompletionPolicy,
  type DailyCompletionsResult,
  getCompletionMonthRange,
  getCompletionMonthsCovering,
  getCompletionYearRange,
} from './daily-completion.model';

/**
 * 서버 tallyDailyCompletions도 같은 표를 읽는다. 앱은 하루짜리 쓰기 뒤 이 계산으로 달력을 고치고 다시 받지 않으므로
 * 두 계산이 어긋나면 어느 한쪽 테스트가 깨진다
 */
const SHARED_DAY_TALLY_CASES = z
  .object({
    dayTally: z.array(
      z.object({
        name: z.string(),
        date: z.iso.date(),
        todos: z.array(
          z.object({
            startDate: z.iso.date(),
            endDate: z.iso.date().nullable(),
            completed: z.boolean(),
            categoryId: z.int(),
            categoryColor: z.string(),
            // 같은 할 일 여러 개(199/200 같은 날)를 한 줄로 적는다
            count: z.int().positive().default(1),
          }),
        ),
        expected: z
          .object({
            totalTodos: z.int(),
            completedTodos: z.int(),
            isComplete: z.boolean(),
            completionRate: z.number(),
            categoryBreakdown: z.array(categoryCompletionSchema),
          })
          .nullable(),
      }),
    ),
  })
  .parse(dailyCompletionCases).dayTally;

describe('getCompletionMonthRange', () => {
  it.each([
    { month: '2026-11-01', startDate: '2026-11-01', endDate: '2026-12-05' },
    { month: '2026-03-01', startDate: '2026-03-01', endDate: '2026-04-04' },
    { month: '2027-08-01', startDate: '2027-08-01', endDate: '2027-09-04' },
  ])('$month 칸은 $startDate(일)부터 $endDate(토)까지다', ({ month, ...expected }) => {
    // When
    const range = getCompletionMonthRange(createDateKey(month));

    // Then
    expect(range).toEqual(expected);
  });
});

describe('getCompletionMonthsCovering', () => {
  it.each([
    { name: '달 안의 주', startDate: '2026-11-23', endDate: '2026-11-29', months: ['2026-11-01'] },
    {
      name: '다음 달 첫 주까지 이어진 앞 달 칸 안의 10일',
      startDate: '2026-11-25',
      endDate: '2026-12-04',
      months: ['2026-11-01'],
    },
    {
      name: '앞 달 칸 밖으로 나가지만 다음 달 칸이 덮는 주',
      startDate: '2026-11-30',
      endDate: '2026-12-06',
      months: ['2026-12-01'],
    },
    {
      name: '어느 한 달 칸도 덮지 못하는 주',
      startDate: '2027-07-26',
      endDate: '2027-08-01',
      months: ['2027-07-01', '2027-08-01'],
    },
    {
      name: '해를 넘기는 10일',
      startDate: '2026-12-28',
      endDate: '2027-01-06',
      months: ['2027-01-01'],
    },
  ])('$name은 $months 달로 받는다', ({ startDate, endDate, months }) => {
    // When
    const covering = getCompletionMonthsCovering({
      startDate: createDateKey(startDate),
      endDate: createDateKey(endDate),
    });

    // Then
    expect(covering).toEqual(months);
  });
});

describe('getCompletionYearRange', () => {
  it.each([
    { name: '평년', year: '2026-01-01', startDate: '2026-01-01', endDate: '2026-12-31' },
    { name: '윤년', year: '2028-01-01', startDate: '2028-01-01', endDate: '2028-12-31' },
  ])(
    '$name은 앞뒤 주를 붙이지 않고 1월 1일부터 12월 31일까지다',
    ({ year, startDate, endDate }) => {
      // When
      const range = getCompletionYearRange(createDateKey(year));

      // Then
      expect(range).toEqual({ startDate, endDate });
    },
  );
});

describe('DailyCompletionPolicy', () => {
  describe('getStatus', () => {
    it.each([
      { totalTodos: 3, completedTodos: 0, expected: 'untouched' },
      { totalTodos: 3, completedTodos: 1, expected: 'partial' },
      { totalTodos: 200, completedTodos: 199, expected: 'partial' },
      { totalTodos: 1, completedTodos: 1, expected: 'complete' },
    ])(
      '$totalTodos개 중 $completedTodos개를 끝낸 날은 $expected다',
      ({ totalTodos, completedTodos, expected }) => {
        // Given
        const completion = createDailyCompletion({
          date: '2026-11-05',
          categoryBreakdown: [createCategoryCompletion({ totalTodos, completedTodos })],
        });

        // When
        const status = DailyCompletionPolicy.getStatus(completion);

        // Then
        expect(status).toBe(expected);
      },
    );
  });

  describe('getRemainingCount', () => {
    it.each([
      { title: '할 일이 없던 날', categoryBreakdown: [], expected: 0 },
      {
        title: '모두 끝낸 날',
        categoryBreakdown: [createCategoryCompletion({ totalTodos: 2, completedTodos: 2 })],
        expected: 0,
      },
      {
        title: '카테고리 하나에 하나 남은 날',
        categoryBreakdown: [
          createCategoryCompletion({ categoryId: 1, totalTodos: 2, completedTodos: 2 }),
          createCategoryCompletion({ categoryId: 2, totalTodos: 3, completedTodos: 2 }),
        ],
        expected: 1,
      },
    ])('$title은 $expected개 남았다', ({ categoryBreakdown, expected }) => {
      // Given
      const completion = createDailyCompletion({ date: '2026-11-05', categoryBreakdown });

      // When
      const remainingCount = DailyCompletionPolicy.getRemainingCount(completion);

      // Then
      expect(remainingCount).toBe(expected);
    });
  });

  describe('getCategoriesByTodoCount', () => {
    it('할 일이 많은 순서이고, 같으면 categoryId 순서다. 하나도 못 끝낸 카테고리도 센다', () => {
      // Given
      const completion = createDailyCompletion({
        date: '2026-11-05',
        categoryBreakdown: [
          createCategoryCompletion({ categoryId: 2, totalTodos: 1, completedTodos: 1 }),
          createCategoryCompletion({ categoryId: 9, totalTodos: 3, completedTodos: 0 }),
          createCategoryCompletion({ categoryId: 10, totalTodos: 3, completedTodos: 3 }),
        ],
      });

      // When
      const categories = DailyCompletionPolicy.getCategoriesByTodoCount(completion);

      // Then
      expect(categories.map((category) => category.categoryId)).toEqual([9, 10, 2]);
    });
  });

  describe('findCategory', () => {
    it.each([
      { name: '그날 할 일이 있는 카테고리는 그 수를', categoryId: 2, expected: 3 },
      { name: '할 일이 없는 카테고리는 없음을', categoryId: 9, expected: null },
    ])('$name 돌려준다', ({ categoryId, expected }) => {
      // Given
      const completion = createDailyCompletion({
        date: '2026-11-05',
        categoryBreakdown: [
          createCategoryCompletion({ categoryId: 1 }),
          createCategoryCompletion({ categoryId: 2, totalTodos: 3 }),
        ],
      });

      // When
      const category = DailyCompletionPolicy.findCategory(completion, categoryId);

      // Then
      expect(category?.totalTodos ?? null).toBe(expected);
    });
  });

  describe('findLargestCategory', () => {
    it.each([
      { name: '할 일이 없는 날', counts: [], expected: null },
      { name: '하나가 가장 많은 날', counts: [1, 3, 2], expected: 2 },
      { name: '둘이 같은 날', counts: [1, 2, 2], expected: 2 },
    ])('$name의 대표 카테고리는 $expected다', ({ counts, expected }) => {
      // Given
      const completion = createDailyCompletion({
        date: '2026-11-05',
        categoryBreakdown: counts.map((totalTodos, index) =>
          createCategoryCompletion({ categoryId: index + 1, totalTodos }),
        ),
      });

      // When
      const category = DailyCompletionPolicy.findLargestCategory(completion);

      // Then
      expect(category?.categoryId ?? null).toBe(expected);
    });
  });

  describe('withTodoDailyCompletion — 서버와 같은 하루 집계 표', () => {
    it.each(SHARED_DAY_TALLY_CASES)('$name', ({ date, todos, expected }) => {
      // Given
      const dateKey = createDateKey(date);
      const empty: DailyCompletionsResult = {
        completions: [],
        totalCompleteDays: 0,
        dateRange: {
          startDate: addDaysToDateKey(dateKey, -7),
          endDate: addDaysToDateKey(dateKey, 7),
        },
      };
      const dayTodos = todos
        .flatMap((todo) => Array.from({ length: todo.count }, () => todo))
        .map((todo, index) =>
          createParentTodo({
            id: index + 1,
            startDate: createDateKey(todo.startDate),
            endDate: todo.endDate == null ? null : createDateKey(todo.endDate),
            completed: todo.completed,
            category: createTodoCategorySummary({
              id: todo.categoryId,
              color: todo.categoryColor,
            }),
          }),
        );

      // When
      const result = DailyCompletionPolicy.withTodoDailyCompletion(empty, dateKey, dayTodos);

      // Then
      expect(result.completions).toEqual(expected == null ? [] : [{ date, ...expected }]);
      expect(result.totalCompleteDays).toBe(expected?.isComplete === true ? 1 : 0);
    });
  });

  describe('withTodoDailyCompletion', () => {
    const DATE = createDateKey('2026-11-05');
    const RED = createTodoCategorySummary({ id: 1, color: '#FF0000' });
    const BLUE = createTodoCategorySummary({ id: 2, color: '#0000FF' });
    const createResult = (): DailyCompletionsResult => ({
      completions: [
        {
          date: createDateKey('2026-11-03'),
          totalTodos: 1,
          completedTodos: 1,
          isComplete: true,
          completionRate: 100,
          categoryBreakdown: [
            { categoryId: 1, color: '#FF0000', totalTodos: 1, completedTodos: 1 },
          ],
        },
        {
          date: DATE,
          totalTodos: 1,
          completedTodos: 0,
          isComplete: false,
          completionRate: 0,
          categoryBreakdown: [
            { categoryId: 1, color: '#FF0000', totalTodos: 1, completedTodos: 0 },
          ],
        },
      ],
      totalCompleteDays: 1,
      dateRange: { startDate: createDateKey('2026-11-01'), endDate: createDateKey('2026-11-07') },
    });

    it('그날 할 일로 숫자·달성·완료율·카테고리별 수를 다시 계산하고 달성한 날 수를 맞춘다', () => {
      // Given
      const todos = [
        createParentTodo({ id: 1, startDate: DATE, category: RED, completed: true }),
        createParentTodo({ id: 2, startDate: DATE, category: RED, completed: true }),
        createParentTodo({ id: 3, startDate: DATE, category: BLUE, completed: false }),
      ];

      // When
      const result = DailyCompletionPolicy.withTodoDailyCompletion(createResult(), DATE, todos);

      // Then
      expect(result.completions[1]).toEqual({
        date: DATE,
        totalTodos: 3,
        completedTodos: 2,
        isComplete: false,
        completionRate: 67,
        categoryBreakdown: [
          { categoryId: 1, color: '#FF0000', totalTodos: 2, completedTodos: 2 },
          { categoryId: 2, color: '#0000FF', totalTodos: 1, completedTodos: 0 },
        ],
      });
      expect(result.totalCompleteDays).toBe(1);
    });

    it('마지막 할 일을 끝내면 달성한 날이 되고 지워서 없어지면 그날 요약이 사라진다', () => {
      // Given
      const done = [createParentTodo({ startDate: DATE, category: RED, completed: true })];

      // When
      const completed = DailyCompletionPolicy.withTodoDailyCompletion(createResult(), DATE, done);
      const emptied = DailyCompletionPolicy.withTodoDailyCompletion(createResult(), DATE, []);

      // Then
      expect(completed.totalCompleteDays).toBe(2);
      expect(emptied.completions.map((completion) => completion.date)).toEqual(['2026-11-03']);
    });

    it('요약이 없던 날에 첫 할 일이 생기면 날짜 순서대로 들어간다', () => {
      // Given
      const todos = [createParentTodo({ startDate: createDateKey('2026-11-04'), category: RED })];

      // When
      const result = DailyCompletionPolicy.withTodoDailyCompletion(
        createResult(),
        createDateKey('2026-11-04'),
        todos,
      );

      // Then
      expect(result.completions.map((completion) => completion.date)).toEqual([
        '2026-11-03',
        '2026-11-04',
        DATE,
      ]);
    });

    it('조회 범위 밖 날짜는 바꾸지 않고 기간 안의 날이면 다른 날 시작한 여러 날 할 일도 센다', () => {
      // Given
      const given = createResult();
      const multiDay = createParentTodo({
        startDate: createDateKey('2026-11-04'),
        endDate: DATE,
        category: BLUE,
      });

      // When
      const outside = DailyCompletionPolicy.withTodoDailyCompletion(
        given,
        createDateKey('2026-11-20'),
        [multiDay],
      );
      const counted = DailyCompletionPolicy.withTodoDailyCompletion(given, DATE, [
        multiDay,
        createParentTodo({ id: 2, startDate: DATE, category: RED }),
      ]);

      // Then
      expect(outside).toBe(given);
      expect(counted.completions[1]?.totalTodos).toBe(2);
    });
  });

  describe('withoutDeletedTodos', () => {
    const FIRST_DAY = createDateKey('2026-03-08');
    const SECOND_DAY = createDateKey('2026-03-09');
    const summary = (date: string, totalTodos: number, completedTodos: number) =>
      createDailyCompletion({
        date,
        categoryBreakdown: [createCategoryCompletion({ totalTodos, completedTodos })],
      });
    const result = {
      completions: [summary(FIRST_DAY, 2, 1), summary(SECOND_DAY, 1, 0)],
      totalCompleteDays: 0,
      dateRange: { startDate: FIRST_DAY, endDate: SECOND_DAY },
    };

    it('여러 날 할 일은 걸친 날마다 빼고 비는 날은 기록에서 없앤다', () => {
      // Given
      const todo = createParentTodo({ startDate: FIRST_DAY, endDate: SECOND_DAY });

      // When
      const next = DailyCompletionPolicy.withoutDeletedTodos(result, [
        { kind: 'todo', todo, removedTodos: [todo] },
      ]);

      // Then
      expect(next.completions).toEqual([summary(FIRST_DAY, 1, 1)]);
      expect(next.totalCompleteDays).toBe(1);
    });

    it('서버가 센 것보다 끝낸 할 일을 많이 지워도 끝낸 수는 음수가 되지 않는다', () => {
      // Given
      const todo = createParentTodo({ startDate: FIRST_DAY, completed: true });
      const counted = { ...result, completions: [summary(FIRST_DAY, 3, 0)] };

      // When
      const next = DailyCompletionPolicy.withoutDeletedTodos(counted, [
        { kind: 'todo', todo, removedTodos: [todo] },
      ]);

      // Then
      expect(next.completions).toEqual([summary(FIRST_DAY, 2, 0)]);
    });

    it('끝낸 할 일을 빼면 완료 개수도 함께 준다', () => {
      // Given
      const todo = createParentTodo({ startDate: FIRST_DAY, completed: true });

      // When
      const next = DailyCompletionPolicy.withoutDeletedTodos(result, [
        { kind: 'todo', todo, removedTodos: [todo] },
      ]);

      // Then
      expect(next.completions[0]).toEqual(summary(FIRST_DAY, 1, 0));
    });

    it('지운 할 일의 카테고리에서만 빼고, 하나도 남지 않은 카테고리는 사라진다', () => {
      // Given
      const RED = createTodoCategorySummary({ id: 1, color: '#FF0000' });
      const BLUE = createTodoCategorySummary({ id: 2, color: '#0000FF' });
      const red = createCategoryCompletion({ categoryId: RED.id, color: RED.color });
      const blue = createCategoryCompletion({
        categoryId: BLUE.id,
        color: BLUE.color,
        totalTodos: 3,
        completedTodos: 2,
      });
      const removedTodos = [
        createParentTodo({ id: 1, startDate: FIRST_DAY, category: RED }),
        createParentTodo({ id: 2, startDate: FIRST_DAY, category: BLUE, completed: true }),
      ];

      // When
      const next = DailyCompletionPolicy.withoutDeletedTodos(
        {
          ...result,
          completions: [createDailyCompletion({ date: FIRST_DAY, categoryBreakdown: [red, blue] })],
        },
        removedTodos.map((todo) => ({ kind: 'todo', todo, removedTodos: [todo] })),
      );

      // Then
      expect(next.completions[0]?.categoryBreakdown).toEqual([
        { ...blue, totalTodos: 2, completedTodos: 1 },
      ]);
    });
  });
});
