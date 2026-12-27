import '@src/shared/i18n/init';
import { TODO_ITEM_LIMITS } from '@aido/api/vocabulary';
import { fail, ok } from '@src/core/errors/result';
import {
  createParentTodo,
  createSubTodo,
} from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import {
  createTodoApiError,
  createTodoDto,
} from '@src/features/planning/todo/__tests__/todo.fixtures';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import {
  createHttpClientStub,
  createPendingResponse,
  createSpeechRecognizerStub,
  createTestDi,
  createTestQueryClient,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { range } from 'es-toolkit';
import { router, useLocalSearchParams } from 'expo-router';

import SubTodoCreateSheetRoute from '../../../../../app/(app)/todo/[todoId]/sub-todos/new';

const DATE = createDateKey('2026-03-08');

async function renderCreateRoute({ subTodoCount = 0 }: { subTodoCount?: number } = {}) {
  const httpClient = createHttpClientStub();
  const pendingPost = createPendingResponse(
    ok({ message: 'ok', todo: createTodoDto({ id: 7, startDate: DATE }) }),
  );
  httpClient.post.mockReturnValue(pendingPost.response);
  const todo = createParentTodo({
    id: 7,
    startDate: DATE,
    subTodos: range(subTodoCount).map((index) =>
      createSubTodo({ id: index + 1, title: `하위 ${index + 1}` }),
    ),
  });
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DATE }), {
    todos: [todo],
    hasNext: false,
    nextCursor: null,
  });
  jest.mocked(useLocalSearchParams).mockReturnValue({ todoId: String(todo.id), date: DATE });

  await renderScreen(<SubTodoCreateSheetRoute />, {
    withLocalDate: true,
    di: createTestDi({
      ports: { httpClient, speechRecognizer: createSpeechRecognizerStub(), queryClient },
    }),
  });
  await layoutSheetRoute();
  await screen.findByTestId('sub-todo-input');

  return { httpClient, settle: pendingPost.settle };
}

async function writeAndSubmit(title: string) {
  await fireEvent.changeText(screen.getByTestId('sub-todo-input'), title);
  await fireEvent(screen.getByTestId('sub-todo-input'), 'submitEditing');
}

describe('SubTodoCreateSheetRoute', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 2, 8, 9), advanceTimers: true });

  it('적은 제목을 두 번 보내도 그 할 일에 하위 할 일을 한 번 만든다', async () => {
    // Given
    const { httpClient, settle } = await renderCreateRoute();
    await fireEvent.changeText(screen.getByTestId('sub-todo-input'), '우유');

    // When
    await userEvent.press(screen.getByTestId('sub-todo-submit'));
    await userEvent.press(screen.getByTestId('sub-todo-submit'));

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(httpClient.post.mock.calls[0]?.[0]).toBe('v1/todos/7/items');
    expect(httpClient.post.mock.calls[0]?.[1]).toMatchObject({ title: '우유' });
    settle();
  });

  it('같은 프레임에 보내기와 완료 키를 함께 눌러도 한 번 만든다', async () => {
    // Given
    const { httpClient, settle } = await renderCreateRoute();
    await fireEvent.changeText(screen.getByTestId('sub-todo-input'), '우유');

    // When
    await act(async () => {
      await fireEvent.press(screen.getByTestId('sub-todo-submit'));
      await fireEvent(screen.getByTestId('sub-todo-input'), 'submitEditing');
    });
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    settle();
  });

  it('완료 키는 저장하고 빈 칸으로 이어 적게 하고, 빈 칸에서 누르면 닫는다', async () => {
    // Given
    const { httpClient, settle } = await renderCreateRoute();
    await writeAndSubmit('우유');

    // When
    await act(async () => settle());

    // Then
    await waitFor(() => expect(screen.getByTestId('sub-todo-input')).toHaveDisplayValue(''));
    expect(router.back).not.toHaveBeenCalled();

    // When
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    await writeAndSubmit('계란');

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(2));
    expect(httpClient.post.mock.calls.map(([, body]) => body)).toMatchObject([
      { title: '우유' },
      { title: '계란' },
    ]);
    await waitFor(() => expect(screen.getByTestId('sub-todo-input')).toHaveDisplayValue(''));

    // When
    await writeAndSubmit('');

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.post).toHaveBeenCalledTimes(2);
  });

  it('보내는 동안 이어 쓴 글은 지우지 않고 완료 키를 눌러도 또 보내지 않는다', async () => {
    // Given
    const { httpClient, settle } = await renderCreateRoute();
    await writeAndSubmit('우유');
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // When
    await writeAndSubmit('우유계란');
    await act(async () => settle());

    // Then
    await waitFor(() => expect(screen.getByTestId('sub-todo-input')).toHaveDisplayValue('계란'));
    expect(httpClient.post).toHaveBeenCalledTimes(1);
  });

  it('저장하다 실패하면 적은 글이 칸에 남고 닫지 않는다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();
    httpClient.post.mockResolvedValue(fail(createTodoApiError()));

    // When
    await writeAndSubmit('우유');
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('sub-todo-input')).toHaveDisplayValue('우유');
    expect(router.back).not.toHaveBeenCalled();
  });

  it.each([
    {
      path: '저장 버튼을 누르면',
      subTodoCount: 0,
      send: () => userEvent.press(screen.getByTestId('sub-todo-submit')),
    },
    {
      path: '완료 키로 스무 개를 채우면',
      subTodoCount: TODO_ITEM_LIMITS.MAX_PER_TODO - 1,
      send: () => fireEvent(screen.getByTestId('sub-todo-input'), 'submitEditing'),
    },
  ])('$path 저장하고 닫는다', async ({ subTodoCount, send }) => {
    // Given
    const { httpClient, settle } = await renderCreateRoute({ subTodoCount });
    await fireEvent.changeText(screen.getByTestId('sub-todo-input'), '우유');

    // When
    await send();
    await act(async () => settle());

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.post).toHaveBeenCalledTimes(1);
  });

  it('제목이 비어 있으면 보내기가 꺼지고 요청을 보내지 않는다', async () => {
    // Given
    const { httpClient } = await renderCreateRoute();
    await fireEvent.changeText(screen.getByTestId('sub-todo-input'), '  ');

    // When
    await userEvent.press(screen.getByTestId('sub-todo-submit'));
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // Then
    expect(screen.getByTestId('sub-todo-submit')).toBeDisabled();
    expect(httpClient.post).not.toHaveBeenCalled();
  });
});
