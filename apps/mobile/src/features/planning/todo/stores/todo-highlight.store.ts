import { createEventChannel } from '@src/core/events/event-channel';
import { createTimerSlots } from '@src/shared/utils/create-timer-slots';

import { TODO_HIGHLIGHT_DURATION_MS } from '../constants/todo.constants';

export interface TodoHighlightStore {
  getSnapshot(): number | null;
  /** 이 할 일 줄을 잠깐 밝힌다. 앞서 밝힌 줄은 바로 꺼진다 */
  highlight(todoId: number): void;
  subscribe(listener: () => void): () => void;
}

/** 시트가 고친 줄은 다른 화면의 목록에 있고, 줄마다 자기 것만 구독해야 목록 전체가 다시 그려지지 않는다 */
export function createTodoHighlightStore(): TodoHighlightStore {
  let highlightedTodoId: number | null = null;
  const changed = createEventChannel('todo-highlight');
  const timers = createTimerSlots<'clear'>();

  const set = (nextTodoId: number | null) => {
    highlightedTodoId = nextTodoId;
    changed.emit();
  };

  return {
    getSnapshot: () => highlightedTodoId,
    highlight: (todoId) => {
      set(todoId);
      timers.set('clear', () => set(null), TODO_HIGHLIGHT_DURATION_MS);
    },
    subscribe: (listener) => changed.subscribe(listener),
  };
}
