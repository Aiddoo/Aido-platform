import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { useSyncExternalStore } from 'react';

import type { Todo } from '../domains/todo.model';

/** 이 목록에서 밝힌 할 일의 자리. 없으면 -1이라 다른 목록의 줄이 밝아져도 다시 그리지 않는다 */
export function useHighlightedTodoIndex(todos: readonly Todo[]): number {
  const todoHighlightStore = useTodoHighlightStore();

  return useSyncExternalStore(todoHighlightStore.subscribe, () => {
    const highlightedTodoId = todoHighlightStore.getSnapshot();
    return todos.findIndex((todo) => todo.id === highlightedTodoId);
  });
}
