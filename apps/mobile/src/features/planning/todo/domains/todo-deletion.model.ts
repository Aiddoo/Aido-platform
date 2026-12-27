import { match, P } from 'ts-pattern';

import type { SubTodo } from './sub-todo.model';
import type { TodoEditScope } from './todo-repeat.model';
import { type Todo, TodoPolicy } from './todo.model';

/** 지우기로 한 할 일이나 그 할 일의 하위 할 일. 단일 할 일은 반복 범위가 없다 */
export type TodoDeletionTarget =
  | { readonly kind: 'todo'; readonly todo: Todo; readonly scope?: TodoEditScope }
  | { readonly kind: 'sub-todo'; readonly todo: Todo; readonly subTodo: SubTodo };

export type TodoDeletion = TodoDeletionTarget & {
  /** 지우기로 한 때 앱이 받아 둔 할 일 중 함께 지워지는 것. 달력 숫자에서 이만큼 뺀다. 하위 할 일은 비어 있다 */
  readonly removedTodos: readonly Todo[];
};

/** 방금 만든 할 일을 되돌릴 때 지울 것. 반복은 만든 회차가 모두 사라진다 */
export function createUndoTarget(todo: Todo): TodoDeletionTarget {
  return TodoPolicy.isRecurringTodo(todo)
    ? { kind: 'todo', todo, scope: 'ALL' }
    : { kind: 'todo', todo };
}

/** 서버는 옮긴 회차도 원래 회차 날짜로 앞뒤를 가른다 */
function getOccurrenceDate({ occurrenceDate, startDate }: Todo) {
  return occurrenceDate ?? startDate;
}

export const TodoDeletionPolicy = {
  // 서버가 함께 지우는 할 일인가. 이후 모두는 끝내지 않은 회차만 지운다. 규칙을 고쳐 나뉜 다른 구간은 묶음 id가 달라 서버만 안다
  isDeleted(deletion: TodoDeletionTarget, todo: Todo): boolean {
    if (deletion.kind === 'sub-todo') {
      return false;
    }
    const { todo: target, scope } = deletion;
    const isTarget = todo.id === target.id;
    const isSameSeries =
      TodoPolicy.isRecurringTodo(target) && todo.recurrenceGroupId === target.recurrenceGroupId;
    return match(scope)
      .with(P.nullish, 'THIS_ONLY', () => isTarget)
      .with(
        'THIS_AND_FOLLOWING',
        () =>
          isSameSeries && getOccurrenceDate(target) <= getOccurrenceDate(todo) && !todo.completed,
      )
      .with('ALL', () => isTarget || isSameSeries)
      .exhaustive();
  },

  // 할 일과 하위 할 일은 id가 겹칠 수 있어 종류까지 본다
  isSameTarget(deletion: TodoDeletionTarget, other: TodoDeletionTarget): boolean {
    return match(deletion)
      .with({ kind: 'todo' }, ({ todo }) => other.kind === 'todo' && other.todo.id === todo.id)
      .with(
        { kind: 'sub-todo' },
        ({ subTodo }) => other.kind === 'sub-todo' && other.subTodo.id === subTodo.id,
      )
      .exhaustive();
  },

  // 할 일을 지우면 서버가 그 하위 할 일도 지운다
  coversSubTodo(deletion: TodoDeletionTarget, other: TodoDeletionTarget): boolean {
    return other.kind === 'sub-todo' && this.isDeleted(deletion, other.todo);
  },

  // 서버에 보내기 전에도 화면에서는 지워진 것으로 본다
  withoutDeleted(deletions: readonly TodoDeletionTarget[], todos: readonly Todo[]): Todo[] {
    return todos
      .filter((todo) => !deletions.some((deletion) => this.isDeleted(deletion, todo)))
      .map((todo) => this.withoutDeletedSubTodos(deletions, todo));
  },

  withoutDeletedSubTodos(deletions: readonly TodoDeletionTarget[], todo: Todo): Todo {
    return deletions.reduce(
      (remaining, deletion) =>
        deletion.kind === 'sub-todo' &&
        TodoPolicy.findSubTodo(remaining, deletion.subTodo.id) != null
          ? TodoPolicy.withSubTodoRemoved(remaining, deletion.subTodo.id)
          : remaining,
      todo,
    );
  },
};
