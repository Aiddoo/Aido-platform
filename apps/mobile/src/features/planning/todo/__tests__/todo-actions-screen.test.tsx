import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import type { DateKey } from '@src/shared/date/date-key';
import { NetworkError } from '@src/shared/errors';
import { t } from '@src/shared/i18n';
import { getToastDurationMs } from '@src/shared/ui/toast/get-toast-duration';
import {
  createAnalyticsStub,
  createPendingResponse,
  createRouteParamsFake,
  createTestDi,
  getTrackedEvents,
  silenceConsole,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { noop } from 'es-toolkit';
import { router } from 'expo-router';

import TodoActionsSheetRoute from '../../../../../app/(app)/todo/[todoId]/actions';
import { getCachedTodoListByDate } from '../queries/todo-cache';
import type { TodoResponse } from '../schemas/todo-response.schema';
import { createParentTodo } from './sub-todo.fixtures';
import { createTodoServer, MEETING, TODAY, TODAY_NOON, WORKOUT } from './todo.test-utils';

const TOMORROW = createDateKey('2026-11-12');
const SHEET_PARAMS = { todoId: WORKOUT.id, date: TODAY };

/** 버튼이 있는 토스트가 떠 있는 시간 */
const ACTION_TOAST_MS = getToastDurationMs({
  hasDescription: false,
  hasAction: true,
  isScreenReaderEnabled: false,
});

function createDetailsDto(todo: TodoResponse) {
  return {
    todo,
    owner: { id: 'clz7x5p8k0010qz0z8z8z8z8z', name: '나', profileImage: null },
    permissions: { canEdit: true, canComment: true, canNudge: false, canThank: false },
    metrics: { viewCount: 0, commentCount: 0 },
  };
}

async function renderTodoActions({
  todoId = WORKOUT.id,
  date = TODAY,
  todos = [WORKOUT, MEETING],
  getServerTodo,
}: {
  todoId?: number;
  date?: DateKey;
  todos?: TodoResponse[];
  getServerTodo?: () => TodoResponse;
} = {}) {
  createRouteParamsFake({ todoId: String(todoId), date });
  const httpClient = createTodoServer({
    todosByDate: { [date]: todos },
    // 받은 감사 요약은 이 화면의 관심이 아니라 받는 중으로 둔다
    get: {
      [`v1/todos/${todoId}/details`]: () =>
        getServerTodo == null
          ? new Promise<never>(noop)
          : Promise.resolve(ok(createDetailsDto(getServerTodo()))),
    },
  });
  const analytics = createAnalyticsStub();
  const rendered = await renderScreen(<TodoActionsSheetRoute />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({ ports: { httpClient, analytics } }),
  });
  await layoutSheetRoute();

  return {
    httpClient,
    analytics,
    di: rendered.di,
    getTodayTitles: () =>
      getCachedTodoListByDate(rendered.queryClient, { date: TODAY })?.todos.map(
        (todo) => todo.title,
      ),
  };
}

describe('TodoActionsSheetRoute', () => {
  setupFakeTimersPerTest({ now: TODAY_NOON });

  it('오늘 할 일에서 내일 하기를 누르면 같은 시각의 내일로 옮기는 요청을 보내고 저장되면 닫는다', async () => {
    // Given
    const { httpClient } = await renderTodoActions();
    const saving = createPendingResponse(
      ok({ message: '저장', todo: { ...WORKOUT, startDate: TOMORROW } }),
    );
    httpClient.patch.mockReturnValue(saving.response);

    // When
    await fireEvent.press(await screen.findByText('내일 하기'));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
    expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/schedule', {
      startDate: TOMORROW,
      endDate: null,
      scheduledTime: '18:00',
      isAllDay: false,
    });
    expect(router.back).not.toHaveBeenCalled();

    // When
    await act(async () => saving.settle());

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  });

  it('다른 날 할 일에서 오늘 하기를 누르면 오늘로 옮기는 요청을 보낸다', async () => {
    // Given
    const tomorrowTodo = { ...WORKOUT, startDate: TOMORROW };
    const { httpClient } = await renderTodoActions({ date: TOMORROW, todos: [tomorrowTodo] });
    httpClient.patch.mockResolvedValue(ok({ message: '저장', todo: WORKOUT }));

    // When
    await fireEvent.press(await screen.findByText('오늘 하기'));

    // Then
    await waitFor(() =>
      expect(httpClient.patch).toHaveBeenCalledWith('v1/todos/1/schedule', {
        startDate: TODAY,
        endDate: null,
        scheduledTime: '18:00',
        isAllDay: false,
      }),
    );
  });

  it('저장하는 동안에는 다른 동작을 눌러도 요청을 더 보내지 않는다', async () => {
    // Given
    const { httpClient } = await renderTodoActions();
    const saving = createPendingResponse(ok({ message: '저장', todo: WORKOUT }));
    httpClient.patch.mockReturnValue(saving.response);
    await fireEvent.press(await screen.findByText('내일 하기'));
    await waitFor(() => expect(screen.getByTestId('todo-action-delete')).toBeDisabled());

    // When
    await fireEvent.press(screen.getByText('내일 하기'));
    await fireEvent.press(screen.getByTestId('todo-action-delete'));
    await fireEvent.press(screen.getByText('시간 및 알림'));

    // Then
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    expect(httpClient.delete).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => saving.settle());
  });

  it('내일 하기의 되돌리기를 누르면 그사이 바뀌지 않은 할 일에 옮기기 전 값을 다시 보낸다', async () => {
    // Given
    const moved = { ...WORKOUT, startDate: TOMORROW };
    let serverTodo: TodoResponse = WORKOUT;
    const { httpClient, analytics } = await renderTodoActions({ getServerTodo: () => serverTodo });
    httpClient.patch.mockImplementation(async () => {
      serverTodo = serverTodo === WORKOUT ? moved : WORKOUT;
      return ok({ message: '저장', todo: serverTodo });
    });
    await fireEvent.press(await screen.findByText('내일 하기'));
    expect(await screen.findByText('내일로 옮겼어요')).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '되돌리기' }));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(2));
    expect(httpClient.patch).toHaveBeenLastCalledWith('v1/todos/1/schedule', {
      startDate: TODAY,
      endDate: null,
      scheduledTime: '18:00',
      isAllDay: false,
    });
    await waitFor(() =>
      expect(getTrackedEvents(analytics, 'todo_undo_completed')).toEqual([
        { kind: 'reschedule', todo_count: 1 },
      ]),
    );
  });

  it('옮긴 뒤 다른 곳에서 또 옮겼으면 되돌리기가 그 값을 덮지 않고 이유를 알린다', async () => {
    // Given
    const moved = { ...WORKOUT, startDate: TOMORROW };
    const movedAgain = { ...WORKOUT, startDate: '2026-11-20' };
    let serverTodo: TodoResponse = WORKOUT;
    const { httpClient, analytics } = await renderTodoActions({ getServerTodo: () => serverTodo });
    httpClient.patch.mockImplementation(async () => {
      serverTodo = movedAgain;
      return ok({ message: '저장', todo: moved });
    });
    await fireEvent.press(await screen.findByText('내일 하기'));

    // When
    await fireEvent.press(await screen.findByRole('button', { name: '되돌리기' }));

    // Then
    expect(await screen.findByText(t('todo:toast.moveUndoOutdated'))).toBeOnTheScreen();
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    expect(getTrackedEvents(analytics, 'todo_undo_completed')).toEqual([]);
  });

  it('삭제하기를 누르면 바로 목록에서 빼고 닫으며, 되돌리기 토스트가 닫힐 때 보낸다', async () => {
    // Given
    const { httpClient, analytics, getTodayTitles } = await renderTodoActions();
    httpClient.delete.mockResolvedValue(ok({ message: '할 일이 삭제되었습니다.' }));
    const deleteAction = await screen.findByTestId('todo-action-delete');
    expect(getTodayTitles()).toEqual(['운동', '회의']);

    // When
    await fireEvent.press(deleteAction);

    // Then
    expect(getTodayTitles()).toEqual(['회의']);
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('할 일을 삭제했어요')).toBeOnTheScreen();
    expect(httpClient.delete).not.toHaveBeenCalled();

    // When
    await act(() => jest.advanceTimersByTimeAsync(ACTION_TOAST_MS));

    // Then
    expect(httpClient.delete.mock.calls).toEqual([['v1/todos/1']]);
    expect(getTodayTitles()).toEqual(['회의']);
    expect(getTrackedEvents(analytics, 'todo_deleted')).toEqual([{ todo_id: 1 }]);
    await waitFor(() => expect(screen.queryByText('할 일을 삭제했어요')).toBeNull());
  });

  it('이어서 지우면 토스트 하나로 합치고 되돌리기 한 번에 모두 되살린다', async () => {
    // Given
    const { httpClient, analytics, di, getTodayTitles } = await renderTodoActions();
    await fireEvent.press(await screen.findByTestId('todo-action-delete'));

    // When
    // 둘째 할 일의 시트에서 지운 것과 같다
    await act(async () =>
      di.todoDeletionSession.hold(
        { kind: 'todo', todo: createParentTodo({ id: MEETING.id, startDate: TODAY }) },
        { holdMs: ACTION_TOAST_MS },
      ),
    );

    // Then
    expect(await screen.findByText('할 일 2개를 삭제했어요')).toBeOnTheScreen();
    expect(getTodayTitles()).toEqual([]);

    // When
    await fireEvent.press(screen.getByRole('button', { name: '되돌리기' }));

    // Then
    await waitFor(() => expect(getTodayTitles()).toEqual(['운동', '회의']));
    await act(() => jest.advanceTimersByTimeAsync(ACTION_TOAST_MS));
    expect(httpClient.delete).not.toHaveBeenCalled();
    expect(getTrackedEvents(analytics, 'todo_undo_completed')).toEqual([
      { kind: 'delete', todo_count: 2 },
    ]);
  });

  it('보내기에 실패하면 할 일을 되살리고 알린다', async () => {
    // Given
    silenceConsole('error');
    const { httpClient, analytics, getTodayTitles } = await renderTodoActions();
    httpClient.delete.mockRejectedValue(new NetworkError());
    await fireEvent.press(await screen.findByTestId('todo-action-delete'));
    expect(getTodayTitles()).toEqual(['회의']);

    // When
    await act(() => jest.advanceTimersByTimeAsync(ACTION_TOAST_MS));

    // Then
    await waitFor(() => expect(getTodayTitles()).toEqual(['운동', '회의']));
    expect(getTrackedEvents(analytics, 'todo_deleted')).toEqual([]);
    expect(await screen.findByText(new NetworkError().message)).toBeOnTheScreen();
  });

  it.each([
    ['수정하기', '/todo/[todoId]/edit'],
    ['날짜 변경', '/todo/[todoId]/date'],
    ['시간 및 알림', '/todo/[todoId]/time'],
    ['카테고리 변경', '/todo/[todoId]/category'],
  ])('%s를 누르면 같은 할 일·날짜의 시트(%s)로 바꾼다', async (label, pathname) => {
    // Given
    await renderTodoActions();

    // When
    await fireEvent.press(await screen.findByText(label));

    // Then
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({ pathname, params: SHEET_PARAMS }),
    );
  });

  it('반복 할 일을 지울 때 이후 할 일까지 고르면 그 범위로 지운다', async () => {
    // Given
    const repeating = {
      ...WORKOUT,
      recurrenceGroupId: 'series-1',
      repeat: { frequency: 'DAILY' as const, end: { type: 'NEVER' as const } },
    };
    const { httpClient, getTodayTitles } = await renderTodoActions({ todos: [repeating, MEETING] });
    httpClient.delete.mockResolvedValue(ok({ message: '할 일이 삭제되었습니다.' }));

    // When
    // 누른 동작은 범위를 고를 때까지 끝나지 않는다
    const button = await screen.findByTestId('todo-action-delete');
    let deleting: Promise<void> | undefined;
    await act(async () => {
      deleting = fireEvent.press(button);
    });
    await screen.findByTestId('todo-scope-select');

    // Then
    expect(getTodayTitles()).toEqual(['운동', '회의']);

    // When
    await fireEvent.press(screen.getByTestId('todo-scope-this-and-following'));
    await fireEvent.press(screen.getByTestId('todo-scope-submit'));
    await deleting;

    // Then
    expect(getTodayTitles()).toEqual(['회의']);
    await act(() => jest.advanceTimersByTimeAsync(ACTION_TOAST_MS));
    expect(httpClient.delete.mock.calls).toEqual([
      ['v1/todos/1', { params: { scope: 'THIS_AND_FOLLOWING' } }],
    ]);
  });

  it('그날 목록에 없는 할 일로 열면 동작을 보이지 않고 시트를 닫는다', async () => {
    // When
    await renderTodoActions({ todoId: 99 });

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('todo-action-delete')).toBeNull();
  });
});
