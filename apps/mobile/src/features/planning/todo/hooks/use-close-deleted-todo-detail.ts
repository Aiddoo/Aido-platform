import { useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { useFocusEffect } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useCloseTodoDetail } from './use-close-todo-detail';
import { useTodoId } from './use-todo-params';

/** 보던 할 일을 메뉴 시트에서 지우면 상세도 닫는다. 시트가 떠 있을 때 뒤로 가면 시트가 닫혀, 상세가 다시 focus될 때까지 기다린다 */
export function useCloseDeletedTodoDetail() {
  const todoDeletionSession = useTodoDeletionSession();
  const [todoId] = useTodoId();
  const close = useCloseTodoDetail();
  const isDeletedRef = useRef(false);

  useEffect(
    () =>
      todoDeletionSession.subscribe((event) => {
        if (event.type === 'held') {
          isDeletedRef.current = event.deletions.some(
            ({ kind, todo }) => kind === 'todo' && todo.id === todoId,
          );
        }
        if (event.type === 'undone') {
          isDeletedRef.current = false;
        }
      }),
    [todoDeletionSession, todoId],
  );

  useFocusEffect(() => {
    if (isDeletedRef.current) {
      isDeletedRef.current = false;
      close();
    }
  });
}
