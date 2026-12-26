import type { SelectablePlannedAction } from '../domains/plan-review-draft.model';
import { PlannedActionPolicy } from '../domains/planned-action.model';

export type PlanHeadline =
  | { kind: 'todos'; count: number }
  | { kind: 'memo' }
  | { kind: 'already-added' };

// 계획 카드 위 머리글이 말할 내용. 문구는 화면이 고른다
export function getPlanHeadline(actions: readonly SelectablePlannedAction[]): PlanHeadline {
  const todos = actions.filter((action) => PlannedActionPolicy.isTodoAction(action));
  const selected = actions.filter((action) => action.isSelected);
  const selectedTodoCount = todos.filter((action) => action.isSelected).length;
  if (selectedTodoCount > 0) {
    return { kind: 'todos', count: selectedTodoCount };
  }
  if (selected.length > 0 || todos.length === 0) {
    return { kind: 'memo' };
  }
  return todos.every((action) => PlannedActionPolicy.isDuplicateAction(action))
    ? { kind: 'already-added' }
    : { kind: 'todos', count: todos.length };
}
