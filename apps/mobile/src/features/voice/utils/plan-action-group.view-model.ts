import { uniq } from 'es-toolkit';

import { getPlannedCategoryId, type PlannedTodo } from '../domains/planned-action.model';

/** 한 카테고리의 카드들 */
interface PlanActionGroup {
  categoryId: number;
  /** 폼 배열에서의 자리. 묶어 보여도 카드를 고칠 때는 이 자리를 쓴다 */
  indexes: number[];
}

/** 먼저 말한 카테고리부터 묶는다 */
export function getPlanActionGroups(
  todos: readonly Pick<PlannedTodo, 'categoryId'>[],
  fallbackCategoryId: number,
): PlanActionGroup[] {
  const categoryIds = todos.map(({ categoryId }) =>
    getPlannedCategoryId(categoryId, fallbackCategoryId),
  );
  return uniq(categoryIds).map((categoryId) => ({
    categoryId,
    indexes: categoryIds.flatMap((id, index) => (id === categoryId ? [index] : [])),
  }));
}

// 화면에 묶어 보인 순서대로 늘어놓는다. 저장 순서가 사용자가 본 순서와 같아진다
export function sortPlanActionsByGroup<TTodo extends Pick<PlannedTodo, 'categoryId'>>(
  todos: readonly TTodo[],
  fallbackCategoryId: number,
): TTodo[] {
  return getPlanActionGroups(todos, fallbackCategoryId).flatMap(({ indexes }) =>
    indexes.flatMap((index) => todos.slice(index, index + 1)),
  );
}
