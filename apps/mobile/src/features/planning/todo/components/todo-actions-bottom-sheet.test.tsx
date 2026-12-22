import '@src/shared/i18n/init';
import { createHttpClientStub, createTestDi, createTestQueryClient } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import { TODO_QUERY_KEYS } from '../queries/todo-query-keys';
import { TodoActionsBottomSheet } from './todo-actions-bottom-sheet';

const DIALOG_TITLE = '이 할 일을 모두 삭제할까요?';

async function renderMultiDayTodoActions() {
  const todo = createParentTodo({ endDate: createDateKey('2026-03-10') });
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  const listKey = TODO_QUERY_KEYS.listByDate({ date: todo.startDate });
  queryClient.setQueryData(listKey, { todos: [todo], hasNext: false, nextCursor: null });
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue({ todoId: String(todo.id), date: todo.startDate });
  const onClose = jest.fn();
  await renderScreen(<TodoActionsBottomSheet.ActionList summary={() => null} onClose={onClose} />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({ ports: { httpClient: createHttpClientStub(), queryClient } }),
  });
  // 누른 동작은 다이얼로그의 답을 기다리는 동안 끝나지 않는다
  const opening = fireEvent.press(screen.getByTestId('todo-action-delete'));
  await screen.findByText(DIALOG_TITLE);

  return { onClose, opening, getTodoCount: () => queryClient.getQueryData(listKey)?.todos.length };
}

describe('TodoActionsBottomSheet', () => {
  it('여러 날 할 일은 모두 삭제를 눌러야 목록에서 빠지고 시트가 닫힌다', async () => {
    // Given
    const { onClose, opening, getTodoCount } = await renderMultiDayTodoActions();
    expect(getTodoCount()).toBe(1);

    // When
    await fireEvent.press(screen.getByRole('button', { name: '모두 삭제' }));
    await opening;

    // Then
    expect(getTodoCount()).toBe(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('여러 날 할 일 삭제를 취소하면 할 일과 시트가 그대로 남는다', async () => {
    // Given
    const { onClose, opening, getTodoCount } = await renderMultiDayTodoActions();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    await opening;

    // Then
    expect(getTodoCount()).toBe(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('하나 더 만들기를 누르면 같은 내용을 채운 작성 창으로 바꿔 연다', async () => {
    // Given
    const todo = createParentTodo();
    const queryClient = createTestQueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: todo.startDate }), {
      todos: [todo],
      hasNext: false,
      nextCursor: null,
    });
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ todoId: String(todo.id), date: todo.startDate });
    const onClose = jest.fn();
    await renderScreen(
      <TodoActionsBottomSheet.ActionList summary={() => null} onClose={onClose} />,
      {
        withLocalDate: true,
        withOverlay: true,
        di: createTestDi({ ports: { httpClient: createHttpClientStub(), queryClient } }),
      },
    );

    // When
    await fireEvent.press(screen.getByTestId('todo-action-duplicate'));

    // Then
    expect(onClose).toHaveBeenCalledWith({
      type: 'replace',
      href: { pathname: '/todo/new', params: { copyTodoId: todo.id, date: todo.startDate } },
    });
  });
});
