import { renderScreenHook } from '@src/testing/render';
import { router, useFocusEffect, useLocalSearchParams, usePathname } from 'expo-router';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import { useCloseDeletedTodoDetail } from './use-close-deleted-todo-detail';

const HOLD_MS = 6000;
const SHOWN = createParentTodo({ id: 5 });
const OTHER = createParentTodo({ id: 6 });

async function renderDetail() {
  jest.mocked(usePathname).mockReturnValue('/todo/5');
  jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: '5' });
  const { di } = await renderScreenHook(() => useCloseDeletedTodoDetail());

  return {
    todoDeletionSession: di.todoDeletionSession,
    /** 메뉴 시트가 닫혀 상세가 다시 focus된다 */
    focusAgain: () => jest.mocked(useFocusEffect).mock.lastCall?.[0](),
  };
}

describe('useCloseDeletedTodoDetail', () => {
  it('보던 할 일을 지우면 메뉴 시트가 닫힌 뒤에 상세를 닫는다', async () => {
    // Given
    const { todoDeletionSession, focusAgain } = await renderDetail();

    // When
    todoDeletionSession.hold({ kind: 'todo', todo: SHOWN }, { holdMs: HOLD_MS });

    // Then
    expect(router.back).not.toHaveBeenCalled();

    // When
    focusAgain();

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
    todoDeletionSession.dispose();
  });

  it('다른 할 일을 지우면 상세를 그대로 둔다', async () => {
    // Given
    const { todoDeletionSession, focusAgain } = await renderDetail();

    // When
    todoDeletionSession.hold({ kind: 'todo', todo: OTHER }, { holdMs: HOLD_MS });
    focusAgain();

    // Then
    expect(router.back).not.toHaveBeenCalled();
    todoDeletionSession.dispose();
  });
});
