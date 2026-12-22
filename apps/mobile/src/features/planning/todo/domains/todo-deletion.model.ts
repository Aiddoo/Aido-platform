import { match, P } from 'ts-pattern';

import type { TodoEditScope } from './todo-repeat.model';
import { type Todo, TodoPolicy } from './todo.model';

/** 지우기로 한 할 일과 반복 범위. 단일 할 일은 범위가 없다 */
export interface TodoDeletionTarget {
  readonly todo: Todo;
  readonly scope?: TodoEditScope;
}

export interface TodoDeletion extends TodoDeletionTarget {
  /** 지우기로 한 때 앱이 받아 둔 할 일 중 함께 지워지는 것. 달력 숫자에서 이만큼 뺀다 */
  readonly removedTodos: readonly Todo[];
}

export const TodoDeletionPolicy = {
  // 서버가 함께 지우는 할 일인가. 이후 모두는 끝내지 않은 회차만 지운다. 규칙을 고쳐 나뉜 다른 구간은 묶음 id가 달라 서버만 안다
  isDeleted(deletion: TodoDeletionTarget, todo: Todo): boolean {
    const { todo: target, scope } = deletion;
    const isTarget = todo.id === target.id;
    const isSameSeries =
      TodoPolicy.isRecurringTodo(target) && todo.recurrenceGroupId === target.recurrenceGroupId;
    return match(scope)
      .with(P.nullish, 'THIS_ONLY', () => isTarget)
      .with(
        'THIS_AND_FOLLOWING',
        () => isSameSeries && target.startDate <= todo.startDate && !todo.completed,
      )
      .with('ALL', () => isTarget || isSameSeries)
      .exhaustive();
  },

  // 서버에 보내기 전에도 화면에서는 지워진 것으로 본다
  withoutDeleted(deletions: readonly TodoDeletionTarget[], todos: readonly Todo[]): Todo[] {
    return todos.filter((todo) => !deletions.some((deletion) => this.isDeleted(deletion, todo)));
  },
};
