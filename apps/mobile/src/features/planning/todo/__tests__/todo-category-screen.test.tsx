import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import {
  createTodoCategoryListDto,
  createTodoCategorySummaryDto,
  createTodoCategoryWithCountDto,
} from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { t } from '@src/shared/i18n';
import {
  createAnalyticsStub,
  createRouteParamsFake,
  createTestDi,
  getTrackedEvents,
} from '@src/testing/core';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import TodoCategorySheetRoute from '../../../../../app/(app)/todo/[todoId]/category';
import type { TodoResponse } from '../schemas/todo-response.schema';
import { createTodoServer, TODAY, TODAY_NOON, WORKOUT } from './todo.test-utils';

const WORK = createTodoCategorySummaryDto({ id: 2, name: '업무' });
const HOBBY = createTodoCategorySummaryDto({ id: 3, name: '취미' });
const REPEATING: TodoResponse = {
  ...WORKOUT,
  recurrenceGroupId: 'series-1',
  repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
};

async function renderTodoCategory(todo: TodoResponse = WORKOUT) {
  createRouteParamsFake({ todoId: String(todo.id), date: TODAY });
  let serverTodo = todo;
  const httpClient = createTodoServer({
    todosByDate: { [TODAY]: [todo] },
    get: {
      'v1/todo-categories': ok(
        createTodoCategoryListDto({
          items: [todo.category, WORK, HOBBY].map((category) =>
            createTodoCategoryWithCountDto(category),
          ),
        }),
      ),
      [`v1/todos/${todo.id}/details`]: async () =>
        ok({
          todo: serverTodo,
          owner: { id: 'clz7x5p8k0010qz0z8z8z8z8z', name: '나', profileImage: null },
          permissions: { canEdit: true, canComment: true, canNudge: false, canThank: false },
          metrics: { viewCount: 0, commentCount: 0 },
        }),
    },
  });
  httpClient.patch.mockImplementation(async (_path, body) => {
    const { categoryId } = Object(body);
    const category = [todo.category, WORK, HOBBY].find(({ id }) => id === categoryId);
    serverTodo = { ...serverTodo, category: category ?? serverTodo.category };
    return ok({ message: '저장', todo: serverTodo });
  });
  const analytics = createAnalyticsStub();
  await renderScreen(<TodoCategorySheetRoute />, {
    withLocalDate: true,
    withOverlay: true,
    di: createTestDi({ ports: { httpClient, analytics } }),
  });
  await layoutSheetRoute();

  return {
    httpClient,
    analytics,
    changeOnServer: (category: TodoResponse['category']) => {
      serverTodo = { ...serverTodo, category };
    },
  };
}

describe('TodoCategorySheetRoute', () => {
  setupFakeTimersPerTest({ now: TODAY_NOON });

  it('카테고리를 누르면 바로 옮기고 닫으며, 되돌리기를 누르면 앞 카테고리로 돌아간다', async () => {
    // Given
    const { httpClient, analytics } = await renderTodoCategory();

    // When
    await fireEvent.press(await screen.findByTestId('category-select-option-2'));

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.patch.mock.calls).toEqual([['v1/todos/1/category', { categoryId: 2 }]]);
    expect(getTrackedEvents(analytics, 'todo_edited')).toEqual([
      { todo_id: 1, field: 'categoryId' },
    ]);
    expect(
      await screen.findByText(t('todo:toast.movedToCategory', { name: '업무' })),
    ).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '되돌리기' }));

    // Then
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(2));
    expect(httpClient.patch).toHaveBeenLastCalledWith('v1/todos/1/category', {
      categoryId: WORKOUT.category.id,
    });
  });

  it('그사이 다른 카테고리로 또 옮겼으면 되돌리기가 그 값을 덮지 않고 이유를 알린다', async () => {
    // Given
    const { httpClient, changeOnServer } = await renderTodoCategory();
    await fireEvent.press(await screen.findByTestId('category-select-option-2'));
    const undo = await screen.findByRole('button', { name: '되돌리기' });
    changeOnServer(HOBBY);

    // When
    await fireEvent.press(undo);

    // Then
    expect(await screen.findByText(t('todo:toast.categoryUndoOutdated'))).toBeOnTheScreen();
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
  });

  it('지금 카테고리를 누르면 요청 없이 닫는다', async () => {
    // Given
    const { httpClient } = await renderTodoCategory();

    // When
    await fireEvent.press(
      await screen.findByTestId(`category-select-option-${WORKOUT.category.id}`),
    );

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.patch).not.toHaveBeenCalled();
  });

  it('반복 할 일은 범위를 먼저 묻고, 이후까지 옮기면 되돌리기를 보이지 않는다', async () => {
    // Given
    const { httpClient, analytics } = await renderTodoCategory(REPEATING);

    // When
    // 누른 동작은 범위를 고를 때까지 끝나지 않는다
    const button = await screen.findByTestId('category-select-option-2');
    let moving: Promise<void> | undefined;
    await act(async () => {
      moving = fireEvent.press(button);
    });
    await screen.findByTestId('todo-scope-select');

    // Then
    expect(httpClient.patch).not.toHaveBeenCalled();

    // When
    await fireEvent.press(screen.getByTestId('todo-scope-this-and-following'));
    await fireEvent.press(screen.getByTestId('todo-scope-submit'));
    await moving;

    // Then
    expect(
      await screen.findByText(t('todo:toast.movedToCategory', { name: '업무' })),
    ).toBeOnTheScreen();
    expect(httpClient.patch.mock.calls).toEqual([
      ['v1/todos/1', { categoryId: 2, scope: 'THIS_AND_FOLLOWING' }],
    ]);
    expect(getTrackedEvents(analytics, 'todo_series_edited')).toEqual([
      { scope: 'THIS_AND_FOLLOWING' },
    ]);
    expect(screen.queryByRole('button', { name: '되돌리기' })).toBeNull();
  });
});
