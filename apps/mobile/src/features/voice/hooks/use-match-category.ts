import { getCachedTodoCategories } from '@src/features/planning/category/queries/todo-category-cache';
import { getCachedTodos } from '@src/features/planning/todo/queries/todo-cache';
import { useQueryClient } from '@tanstack/react-query';

import { PlannedActionPolicy, type PlannedTodo } from '../domains/planned-action.model';

/** 카테고리를 모르는 할 일에 말과 맞는 내 카테고리를 넣는 함수. 캐시에 있는 값만 읽고 따로 요청하지 않는다 */
export function useMatchCategory(): (todo: PlannedTodo) => PlannedTodo {
  const queryClient = useQueryClient();

  return (todo) =>
    PlannedActionPolicy.withMatchingCategory(todo, {
      categories: getCachedTodoCategories(queryClient)?.categories ?? [],
      todos: getCachedTodos(queryClient),
    });
}
