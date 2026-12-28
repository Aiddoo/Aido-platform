import { getPlannedCategoryId, type PlannedTodo } from '../domains/planned-action.model';

// 숫자 키도 먼저 말한 순서를 유지해야 한다. 폼에서는 위치 대신 actionId로 카드를 고친다.
export function getPlanActionGroups<TTodo extends Pick<PlannedTodo, 'categoryId'>>(
  todos: readonly TTodo[],
  fallbackCategoryId: number,
) {
  return Map.groupBy(todos, (todo) => getPlannedCategoryId(todo.categoryId, fallbackCategoryId));
}

export function sortPlanActionsByGroup<TTodo extends Pick<PlannedTodo, 'categoryId'>>(
  todos: readonly TTodo[],
  fallbackCategoryId: number,
): TTodo[] {
  return [...getPlanActionGroups(todos, fallbackCategoryId).values()].flat();
}
