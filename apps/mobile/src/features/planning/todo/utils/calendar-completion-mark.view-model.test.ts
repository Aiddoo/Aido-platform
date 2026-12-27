import { createDateKey } from '@src/testing/date-key';
import { range } from 'es-toolkit';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import {
  getCompletionMark,
  shouldWind,
  type ShownDay,
} from './calendar-completion-mark.view-model';

const DATE = '2026-12-25';

/** 색이 모두 다른 카테고리. 수를 준 만큼 만든다 */
function createCategories(totals: readonly number[]) {
  return totals.map((totalTodos, index) =>
    createCategoryCompletion({
      categoryId: index + 1,
      color: `#00000${index + 1}`,
      totalTodos,
    }),
  );
}

describe('getCompletionMark', () => {
  it('할 일이 없는 날은 표시가 없다', () => {
    // Given
    const completion = createDailyCompletion({ date: DATE, categoryBreakdown: [] });

    // When
    const mark = getCompletionMark(completion);

    // Then
    expect(mark).toBeNull();
  });

  it.each([1, 4])('카테고리 %i개는 카테고리 순서대로 모두 제 색이다', (categoryCount) => {
    // Given
    const categoryBreakdown = createCategories(range(categoryCount).map((index) => index + 1));

    // When
    const mark = getCompletionMark(createDailyCompletion({ date: DATE, categoryBreakdown }));

    // Then
    expect(mark?.strands.map((strand) => strand.color)).toEqual(
      categoryBreakdown.map((category) => category.color),
    );
  });

  it.each([
    { name: '다섯 개', totals: [1, 5, 2, 4, 3], shown: [2, 4, 5], restTodos: 3 },
    { name: '여덟 개', totals: [9, 1, 8, 1, 7, 1, 1, 1], shown: [1, 3, 5], restTodos: 5 },
    { name: '셋째 자리가 같은 다섯 개', totals: [5, 4, 2, 2, 1], shown: [1, 2, 3], restTodos: 3 },
  ])(
    '카테고리 $name면 할 일이 많은 셋을 카테고리 순서로 두고 나머지를 색 없는 한 가닥으로 묶는다',
    ({ totals, shown, restTodos }) => {
      // Given
      const categoryBreakdown = createCategories(totals);

      // When
      const mark = getCompletionMark(createDailyCompletion({ date: DATE, categoryBreakdown }));

      // Then
      expect(mark?.strands.map((strand) => strand.color)).toEqual([
        ...shown.map((categoryId) => `#00000${categoryId}`),
        null,
      ]);
      expect(mark?.strands.at(-1)?.totalTodos).toBe(restTodos);
    },
  );

  it('색이 같은 카테고리는 대소문자가 달라도 한 가닥으로 합쳐, 색이 넷이면 묶지 않는다', () => {
    // Given
    const categoryBreakdown = [
      createCategoryCompletion({ categoryId: 1, color: '#FF6B43', totalTodos: 2 }),
      createCategoryCompletion({ categoryId: 2, color: '#0000FF' }),
      createCategoryCompletion({ categoryId: 3, color: '#00FF00' }),
      createCategoryCompletion({ categoryId: 4, color: '#FFFF00' }),
      createCategoryCompletion({ categoryId: 5, color: '#ff6b43', completedTodos: 1 }),
    ];

    // When
    const mark = getCompletionMark(createDailyCompletion({ date: DATE, categoryBreakdown }));

    // Then
    expect(mark?.strands).toMatchObject([
      { color: '#FF6B43', totalTodos: 3, completedTodos: 1 },
      { color: '#0000FF', totalTodos: 1, completedTodos: 0 },
      { color: '#00FF00', totalTodos: 1, completedTodos: 0 },
      { color: '#FFFF00', totalTodos: 1, completedTodos: 0 },
    ]);
  });

  it('하나를 끝내면 key가 바뀌고, 수와 색이 같은 다른 날은 같은 key다', () => {
    // Given
    const createDay = (date: string, completedTodos: number) =>
      createDailyCompletion({
        date,
        categoryBreakdown: [createCategoryCompletion({ totalTodos: 3, completedTodos })],
      });

    // When
    const [before, after, anotherDay] = [
      getCompletionMark(createDay(DATE, 1)),
      getCompletionMark(createDay(DATE, 2)),
      getCompletionMark(createDay('2026-12-26', 2)),
    ];

    // Then
    expect(after?.key).not.toBe(before?.key);
    expect(anotherDay?.key).toBe(after?.key);
  });
});

describe('shouldWind', () => {
  const SHOWN: ShownDay = { dateKey: createDateKey(DATE), markKey: '1/3', isLoaded: true };

  it.each<{
    name: string;
    previous: Partial<ShownDay>;
    current: Partial<ShownDay>;
    expected: boolean;
  }>([
    {
      name: '보고 있던 날에 하나를 끝낸 때',
      previous: {},
      current: { markKey: '2/3' },
      expected: true,
    },
    {
      name: '할 일이 없던 날에 첫 할 일이 생긴 때',
      previous: { markKey: undefined },
      current: {},
      expected: true,
    },
    { name: '같은 값을 다시 받은 때', previous: {}, current: {}, expected: false },
    {
      name: '기록을 처음 받은 때',
      previous: { markKey: undefined, isLoaded: false },
      current: {},
      expected: false,
    },
    {
      name: '다시 받는 중이라 기록이 없는 때',
      previous: {},
      current: { markKey: undefined, isLoaded: false },
      expected: false,
    },
    {
      name: '표시가 다른 날로 옮긴 때',
      previous: {},
      current: { dateKey: createDateKey('2026-12-26'), markKey: '2/3' },
      expected: false,
    },
    {
      name: '그날의 할 일을 모두 지운 때',
      previous: {},
      current: { markKey: undefined },
      expected: false,
    },
  ])('$name에는 $expected다', ({ previous, current, expected }) => {
    // When
    const result = shouldWind({ ...SHOWN, ...previous }, { ...SHOWN, ...current });

    // Then
    expect(result).toBe(expected);
  });
});
