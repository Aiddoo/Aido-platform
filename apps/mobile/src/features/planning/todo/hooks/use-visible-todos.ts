import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { useState, useSyncExternalStore } from 'react';

import type { Todo } from '../domains/todo.model';
import { getVisibleTodos, VISIBLE_ROWS_STEP } from '../utils/todo-group.view-model';

/** 많은 줄을 스무 줄씩 보인다. 접힌 곳의 할 일을 밝히면 거기까지 펴고, 빛이 꺼져도 다시 접지 않는다 */
export function useVisibleTodos(todos: Todo[]) {
  const [rowLimit, setRowLimit] = useState(VISIBLE_ROWS_STEP);
  const [revealedRowCount, setRevealedRowCount] = useState(0);
  const [firstShownTodoId, setFirstShownTodoId] = useState<number | null>(null);
  const highlightedRowCount = useHighlightedTodoIndex(todos) + 1;

  if (revealedRowCount < highlightedRowCount) {
    setRevealedRowCount(highlightedRowCount);
  }

  const visibleTodos = getVisibleTodos(todos, { rowLimit, revealedRowCount });

  return {
    visibleTodos,
    hiddenTodoCount: todos.length - visibleTodos.length,
    /** 이 줄들 가운데 밝힌 할 일이 있었는지 */
    hasRevealedTodo: 0 < revealedRowCount,
    /** "더 보기"로 새로 보인 첫 할 일. 스크린리더가 버튼 대신 이 줄부터 이어 읽는다 */
    firstShownTodoId,
    showMore: () => {
      setFirstShownTodoId(todos[visibleTodos.length]?.id ?? null);
      setRowLimit((current) => current + VISIBLE_ROWS_STEP);
    },
  };
}

/** 이 목록에서 밝힌 할 일의 자리. 없으면 -1이라 다른 목록의 줄이 밝아져도 다시 그리지 않는다 */
function useHighlightedTodoIndex(todos: readonly Todo[]): number {
  const todoHighlightStore = useTodoHighlightStore();

  return useSyncExternalStore(todoHighlightStore.subscribe, () => {
    const highlightedTodoId = todoHighlightStore.getSnapshot();
    if (highlightedTodoId == null) {
      return -1;
    }
    return todos.findIndex((todo) => todo.id === highlightedTodoId);
  });
}
