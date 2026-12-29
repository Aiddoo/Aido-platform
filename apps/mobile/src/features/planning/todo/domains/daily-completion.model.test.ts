import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { DailyCompletionPolicy } from './daily-completion.model';

describe('DailyCompletionPolicy', () => {
  describe('getStatus', () => {
    it('완료 수와 전체 수가 같아도 서버가 미달성으로 보낸 날은 다 한 날이 아니다', () => {
      // Given
      const completion = createDailyCompletion({
        date: '2026-11-05',
        categoryBreakdown: [createCategoryCompletion({ totalTodos: 1, completedTodos: 1 })],
      });

      // When
      const status = DailyCompletionPolicy.getStatus({ ...completion, isComplete: false });

      // Then
      expect(status).toBe('partial');
    });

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
});
