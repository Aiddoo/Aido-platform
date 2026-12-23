import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { useSyncExternalStore } from 'react';

/** 이 할 일의 줄이 밝아지고 꺼질 때만 다시 그린다 */
export function useIsTodoHighlighted(todoId: number): boolean {
  const todoHighlightStore = useTodoHighlightStore();

  return useSyncExternalStore(
    todoHighlightStore.subscribe,
    () => todoHighlightStore.getSnapshot() === todoId,
  );
}
