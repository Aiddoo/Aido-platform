import {
  createTodoCategory,
  createTodoCategoryWithCount,
} from '../__tests__/todo-category.fixtures';
import { TodoCategoriesPolicy } from './todo-categories.model';

const PERSONAL = createTodoCategoryWithCount({ id: 1, name: '개인', todoCount: 4 });
const WORKOUT = createTodoCategoryWithCount({ id: 3, name: '운동', todoCount: 12 });

describe('TodoCategoriesPolicy', () => {
  describe('withTodoCountChanged', () => {
    it('할 일을 지운 만큼 그 카테고리 개수만 줄고 다른 카테고리는 그대로다', () => {
      // Given
      const result = { categories: [PERSONAL, WORKOUT] };

      // When
      const next = TodoCategoriesPolicy.withTodoCountChanged(result, {
        categoryId: WORKOUT.id,
        delta: -1,
      });

      // Then
      expect(next.categories).toEqual([PERSONAL, { ...WORKOUT, todoCount: 11 }]);
    });

    it('이미 0개인 카테고리에서 빼도 음수가 되지 않는다', () => {
      // Given
      const empty = createTodoCategoryWithCount({ id: 5, todoCount: 0 });

      // When
      const next = TodoCategoriesPolicy.withTodoCountChanged(
        { categories: [empty] },
        { categoryId: empty.id, delta: -1 },
      );

      // Then
      expect(next.categories).toEqual([empty]);
    });
  });

  describe('withCategoryDeleted', () => {
    it('옮겼으면 지운 카테고리를 빼고 옮긴 곳에 옮긴 할 일 수를 더한다', () => {
      // Given
      const result = { categories: [PERSONAL, WORKOUT] };

      // When
      const next = TodoCategoriesPolicy.withCategoryDeleted(result, WORKOUT.id, {
        todoHandling: 'move',
        todoCount: 12,
        moveToCategoryId: PERSONAL.id,
      });

      // Then
      // 4개 + 옮긴 12개
      expect(next.categories).toEqual([{ ...PERSONAL, todoCount: 16 }]);
    });

    it('함께 지웠으면 다른 카테고리 개수는 그대로다', () => {
      // Given
      const deletionResult = {
        todoHandling: 'delete',
        todoCount: 12,
        moveToCategoryId: null,
      } as const;
      const result = { categories: [PERSONAL, WORKOUT] };

      // When
      const next = TodoCategoriesPolicy.withCategoryDeleted(result, WORKOUT.id, deletionResult);

      // Then
      expect(next.categories).toEqual([PERSONAL]);
    });
  });

  describe('withCategorySaved', () => {
    const SAVED = createTodoCategory({ id: 8, name: '운동', color: '#51CF66', sortOrder: 2 });

    it('만들기 응답의 서버 id·정렬로 임시 행만 바꾸고 할 일 수는 그대로 둔다', () => {
      // Given
      const optimistic = createTodoCategoryWithCount({ id: -5, name: '운동', sortOrder: 9 });
      const result = { categories: [PERSONAL, optimistic] };

      // When
      const next = TodoCategoriesPolicy.withCategorySaved(result, optimistic.id, SAVED);

      // Then
      expect(next.categories).toEqual([PERSONAL, { ...SAVED, todoCount: 0 }]);
    });

    it('응답 전에 다시 받아 임시 행이 사라졌으면 서버 행을 끝에 붙인다', () => {
      // Given
      const result = { categories: [PERSONAL] };

      // When
      const next = TodoCategoriesPolicy.withCategorySaved(result, -5, SAVED);

      // Then
      expect(next.categories).toEqual([PERSONAL, { ...SAVED, todoCount: 0 }]);
    });

    it('다시 받은 목록에 이미 서버 행이 있으면 그대로 둔다', () => {
      // Given
      const fetched = createTodoCategoryWithCount({ ...SAVED, todoCount: 1 });
      const result = { categories: [PERSONAL, fetched] };

      // When
      const next = TodoCategoriesPolicy.withCategorySaved(result, -5, SAVED);

      // Then
      expect(next).toBe(result);
    });
  });
});
