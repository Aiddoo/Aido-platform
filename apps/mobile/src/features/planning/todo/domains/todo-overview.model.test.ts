import { TodoOverviewPolicy } from './todo-overview.model';

describe('TodoOverviewPolicy', () => {
  describe('withTodoCreated', () => {
    it('이미 만든 적이 있으면 같은 값을 돌려준다', () => {
      // Given
      const overview = { hasTodo: true, hasCompletedTodo: false, hasActiveRepeat: false };

      // When
      const created = TodoOverviewPolicy.withTodoCreated(overview);

      // Then
      expect(created).toBe(overview);
    });
  });

  describe('withTodoCompleted', () => {
    it('이미 끝낸 적이 있으면 같은 값을 돌려준다', () => {
      // Given
      const overview = { hasTodo: true, hasCompletedTodo: true, hasActiveRepeat: false };

      // When
      const completed = TodoOverviewPolicy.withTodoCompleted(overview);

      // Then
      expect(completed).toBe(overview);
    });

    it('끝낸 적이 없던 기록은 끝낸 적 있음으로 바뀐다', () => {
      // Given
      const overview = { hasTodo: true, hasCompletedTodo: false, hasActiveRepeat: false };

      // When
      const completed = TodoOverviewPolicy.withTodoCompleted(overview);

      // Then
      expect(completed).toEqual({ hasTodo: true, hasCompletedTodo: true, hasActiveRepeat: false });
    });
  });
});
