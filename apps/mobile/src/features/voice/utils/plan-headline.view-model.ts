import type { SelectablePlannedTodo } from '../domains/plan-review-draft.model';
import { PlannedActionPolicy } from '../domains/planned-action.model';

export type PlanHeadline = { kind: 'todos'; count: number } | { kind: 'already-added' };

// 계획 카드 위 머리글이 말할 내용. 문구는 화면이 고른다
export function getPlanHeadline(todos: readonly SelectablePlannedTodo[]): PlanHeadline {
  const selectedCount = todos.filter(({ isSelected }) => isSelected).length;
  if (selectedCount > 0) {
    return { kind: 'todos', count: selectedCount };
  }
  return todos.every((todo) => PlannedActionPolicy.isDuplicateTodo(todo))
    ? { kind: 'already-added' }
    : { kind: 'todos', count: todos.length };
}
