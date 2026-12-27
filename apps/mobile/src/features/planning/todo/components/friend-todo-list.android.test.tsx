import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import type { NudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import {
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  createTestQueryClient,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { stubWindowDimensions } from '@src/testing/window-dimensions';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { noop } from 'es-toolkit';
import { router } from 'expo-router';
import { Suspense } from 'react';

import { createFriendTodo } from '../__tests__/sub-todo.fixtures';
import { TODO_QUERY_KEYS } from '../queries/todo-query-keys';
import { FriendTodoList } from './friend-todo-list';

const FRIEND_ID = 'cmfriend000000000000000001';
const FRIEND = {
  id: FRIEND_ID,
  remindNudgeAvailability: { state: 'AVAILABLE', availableAt: null },
} as const;
const DATE = createDateKey('2026-03-08');
const TITLE = '친구 할 일';

async function renderFriendTodo(nudgeAvailability: NudgeAvailability) {
  stubWindowDimensions(390);
  createRouteParamsFake({ friendId: FRIEND_ID, date: DATE });
  const todo = createFriendTodo({ id: 7, title: TITLE, startDate: DATE, nudgeAvailability });
  const httpClient = createHttpClientStub();
  httpClient.get.mockResolvedValue(ok(createPreferenceDto()));
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(TODO_QUERY_KEYS.friendListByDate({ userId: FRIEND_ID, date: DATE }), {
    todos: [todo],
    hasNext: false,
    nextCursor: null,
  });
  const onNudge = jest.fn();
  await renderScreen(
    <Suspense fallback={null}>
      <FriendTodoList friend={FRIEND} onNudge={onNudge} emptyAction={null}>
        {() => null}
      </FriendTodoList>
    </Suspense>,
    {
      di: createTestDi({ ports: { httpClient, queryClient } }),
      withLocalDate: true,
      withOverlay: true,
    },
  );
  const title = await screen.findByText(TITLE);
  await act(async () => {
    // 길게 누르기는 시트의 답을 기다리는 동안 끝나지 않아 기다리지 않는다
    fireEvent(title, 'longPress').catch(noop);
  });

  return { todo, onNudge };
}

describe('Android의 친구 할 일 길게 누르기', () => {
  it('상세와 콕이 있는 시트를 열고, 콕을 고르면 그 할 일을 콕한다', async () => {
    // Given
    const { todo, onNudge } = await renderFriendTodo({ state: 'AVAILABLE', availableAt: null });

    // When
    await fireEvent.press(await screen.findByText('콕 찌르기'));

    // Then
    await waitFor(() => expect(onNudge).toHaveBeenCalledTimes(1));
    expect(onNudge).toHaveBeenCalledWith(todo);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('찌를 수 없는 할 일이면 상세만 고를 수 있다', async () => {
    // Given
    const { todo, onNudge } = await renderFriendTodo({ state: 'UNAVAILABLE', availableAt: null });
    const detail = await screen.findByText('댓글');
    expect(screen.queryByText('콕 찌르기')).toBeNull();

    // When
    await fireEvent.press(detail);

    // Then
    await waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith({
        pathname: '/todo/[todoId]',
        params: { todoId: todo.id },
      }),
    );
    expect(onNudge).not.toHaveBeenCalled();
  });
});
