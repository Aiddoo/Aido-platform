import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  createTestQueryClient,
  getTrackedEvents,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import {
  createParentTodo,
  createSubTodo,
  createTodoListResult,
} from '../__tests__/sub-todo.fixtures';
import { createTodoDto } from '../__tests__/todo.fixtures';
import { getCachedTodoListByDate } from '../queries/todo-cache';
import { TODO_QUERY_KEYS } from '../queries/todo-query-keys';
import { SubTodoActionsBottomSheet } from './sub-todo-actions-bottom-sheet';

const TODO = createParentTodo({
  id: 7,
  subTodos: [createSubTodo({ id: 3, title: '장 보기' }), createSubTodo({ id: 4, title: '요리' })],
});

async function renderSubTodoActions() {
  createRouteParamsFake({ todoId: String(TODO.id), subTodoId: '3', date: TODO.startDate });
  const httpClient = createHttpClientStub();
  httpClient.delete.mockResolvedValue(
    ok({ message: '삭제', todo: createTodoDto({ id: TODO.id }) }),
  );
  const analytics = createAnalyticsStub();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(
    TODO_QUERY_KEYS.listByDate({ date: TODO.startDate }),
    createTodoListResult({ todos: [TODO] }),
  );
  const { di } = await renderScreen(<SubTodoActionsBottomSheet />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({ ports: { httpClient, analytics, queryClient } }),
  });

  return {
    httpClient,
    analytics,
    di,
    getSubTodoTitles: () =>
      getCachedTodoListByDate(queryClient, { date: TODO.startDate })?.todos[0]?.subTodos.map(
        ({ title }) => title,
      ),
  };
}

describe('SubTodoActionsBottomSheet', () => {
  setupFakeTimersPerTest();

  it('지우면 바로 빠지며 닫히고, 되돌리면 제자리에 돌아와 요청을 보내지 않는다', async () => {
    // Given
    const { httpClient, di, getSubTodoTitles } = await renderSubTodoActions();

    // When
    await fireEvent.press(await screen.findByText('삭제하기'));

    // Then
    expect(getSubTodoTitles()).toEqual(['요리']);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await screen.findByText('하위 할 일을 삭제했어요')).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '되돌리기' }));
    await act(async () => di.todoDeletionSession.flush());

    // Then
    expect(getSubTodoTitles()).toEqual(['장 보기', '요리']);
    expect(httpClient.delete).not.toHaveBeenCalled();
  });

  it('연달아 눌러도 그 항목을 지우는 요청을 한 번 보내고 한 번 센다', async () => {
    // Given
    const { httpClient, analytics, di } = await renderSubTodoActions();
    const deleteAction = await screen.findByText('삭제하기');

    // When
    await act(async () => {
      await fireEvent.press(deleteAction);
      await fireEvent.press(deleteAction);
    });
    await act(async () => di.todoDeletionSession.flush());

    // Then
    expect(httpClient.delete.mock.calls).toEqual([['v1/todos/7/items/3']]);
    expect(getTrackedEvents(analytics, 'todo_item_deleted')).toEqual([{ todo_id: 7, item_id: 3 }]);
  });
});
