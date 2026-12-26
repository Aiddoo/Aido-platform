import { ok } from '@src/core/errors/result';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import {
  createTodoCategorySummary,
  createTodoCategoryWithCount,
} from '@src/features/planning/category/__tests__/todo-category.fixtures';
import '@src/shared/i18n/init';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import {
  createHttpClientStub,
  createPendingResponse,
  createTestQueryClient,
  createTestDi,
  deliverQueryNotifications,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { cloneDeep, countBy, range, uniqBy } from 'es-toolkit';
import { useLocalSearchParams } from 'expo-router';
import { Suspense } from 'react';
import { Text } from 'react-native';
import { ScrollViewContainer } from 'react-native-reorderable-list';

import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import { createParentTodo, createSubTodo } from '../__tests__/sub-todo.fixtures';
import { createTodoDto } from '../__tests__/todo.fixtures';
import { getCompletionMonthRange } from '../domains/daily-completion.model';
import type { Todo } from '../domains/todo.model';
import { updateCachedTodo } from '../queries/todo-cache';
import { TODO_QUERY_KEYS } from '../queries/todo-query-keys';
import { TodoList } from './todo-list';
import { TodoRow } from './todo-row';

const DATE = createDateKey('2026-03-08');

/** 카테고리마다 줄 수만큼. 앞의 둘은 이미 끝내 아래 묶음에 있다. 셋부터는 한 줄로 접힌다 */
function createTodosInCategories(categoryCount: number, rowCount: number): Todo[] {
  return range(categoryCount * rowCount).map((index) =>
    createParentTodo({
      id: index + 1,
      title: `할 일 ${index + 1}`,
      startDate: DATE,
      completed: index % rowCount < 2,
      category: createTodoCategorySummary({
        id: Math.floor(index / rowCount) + 1,
        name: `카테고리 ${Math.floor(index / rowCount) + 1}`,
      }),
    }),
  );
}

async function renderTodoList(...todos: Todo[]) {
  const httpClient = createHttpClientStub();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  jest.mocked(useLocalSearchParams).mockReturnValue({ date: DATE });
  queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DATE }), {
    todos,
    hasNext: false,
    nextCursor: null,
  });
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: uniqBy(todos, ({ category }) => category.id).map(({ category }) =>
      createTodoCategoryWithCount({ ...category, sortOrder: category.id, todoCount: 1 }),
    ),
  });
  queryClient.setQueryData(
    PREFERENCE_QUERY_KEYS.current(),
    createPreference({ timeFormat: 'TWELVE_HOUR' }),
  );

  await renderScreen(
    <ScrollViewContainer>
      <Suspense fallback={<Text>loading</Text>}>
        <TodoList />
      </Suspense>
    </ScrollViewContainer>,
    { withLocalDate: true, di: createTestDi({ ports: { httpClient, queryClient } }) },
  );

  return { httpClient, queryClient };
}

describe('TodoList', () => {
  describe('낙관적 표시', () => {
    it('첫 하위 항목을 낙관적으로 더하면 막대와 함께 행도 바로 보인다', async () => {
      // Given
      const { queryClient } = await renderTodoList(createParentTodo({ startDate: DATE }));
      await fireEvent.press(screen.getByText('테스트 할일'));

      // When
      await act(async () => {
        updateCachedTodo(queryClient, { date: DATE, todoId: 1 }, (todo) => ({
          ...todo,
          subTodos: [createSubTodo({ id: -1, title: '첫 항목' })],
        }));
      });

      // Then
      expect(await screen.findByText('첫 항목')).toBeOnTheScreen();
    });

    it('임시 하위 항목은 응답 전까지 체크를 막아 임시 id로 요청을 보내지 않는다', async () => {
      // When
      await renderTodoList(
        createParentTodo({
          startDate: DATE,
          subTodos: [createSubTodo({ id: -1, title: '첫 항목' })],
        }),
      );

      // Then
      expect(screen.getByTestId('sub-todo-checkbox--1')).toBeDisabled();
    });

    it('다시 받은 목록의 서버 id가 행에 바로 쓰여 임시 id로 요청을 보내지 않는다', async () => {
      // Given
      const { queryClient } = await renderTodoList(
        createParentTodo({
          startDate: DATE,
          subTodos: [createSubTodo({ id: -1, title: '첫 항목' })],
        }),
      );

      // When
      await act(async () => {
        queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DATE }), {
          todos: [
            createParentTodo({
              startDate: DATE,
              subTodos: [createSubTodo({ id: 77, title: '첫 항목' })],
            }),
          ],
          hasNext: false,
          nextCursor: null,
        });
      });

      // Then
      expect(await screen.findByTestId('sub-todo-checkbox-77')).toBeOnTheScreen();
    });

    it('하위 항목 체크는 서버 응답 전에 행에 바로 반영된다', async () => {
      // Given
      const pending = createPendingResponse(ok({ todo: {} }));
      const { httpClient } = await renderTodoList(
        createParentTodo({
          startDate: DATE,
          subTodos: [createSubTodo({ id: 5, title: '기존 항목' })],
        }),
      );
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await fireEvent.press(screen.getByTestId('sub-todo-checkbox-5'));

      // Then
      await waitFor(() => {
        expect(screen.getByTestId('sub-todo-checkbox-5')).toBeChecked();
      });
      pending.settle();
    });
  });

  it('하루를 끝까지 읽지 못하면 카테고리 옆에 서버가 센 수를 보인다', async () => {
    // Given
    const todo = createParentTodo({ startDate: DATE });
    const { queryClient } = await renderTodoList(todo);
    expect(screen.getByText('0/1')).toBeOnTheScreen();

    // When
    await act(async () => {
      queryClient.setQueryData(
        TODO_QUERY_KEYS.completionsByMonth({ month: createDateKey('2026-03-01') }),
        {
          completions: [
            createDailyCompletion({
              date: DATE,
              categoryBreakdown: [
                createCategoryCompletion({
                  categoryId: todo.category.id,
                  totalTodos: 30,
                  completedTodos: 12,
                }),
              ],
            }),
          ],
          totalCompleteDays: 0,
          dateRange: getCompletionMonthRange(createDateKey('2026-03-01')),
        },
      );
      queryClient.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DATE }), {
        todos: [todo],
        hasNext: true,
        nextCursor: 1,
      });
      await deliverQueryNotifications();
    });

    // Then
    expect(await screen.findByText('12/30')).toBeOnTheScreen();
  });

  // 화면 테스트는 렌더 횟수를 보지 않지만, 긴 목록에서 바뀐 줄만 그린다는 규칙은 이 사례만 지킨다
  describe('다시 그리기', () => {
    /** 줄마다 하나씩 있는 도장이 그려진 횟수로 줄을 센다. 처음 그린 횟수는 뺀다 */
    async function renderCountedRows() {
      const drawStamp = jest.spyOn(TodoRow, 'Checkbox');
      const view = await renderTodoList(...createTodosInCategories(4, 10));
      await act(deliverQueryNotifications);
      const initialRowCount = uniqBy(drawStamp.mock.calls, ([{ testID }]) => testID).length;
      drawStamp.mockClear();

      return {
        ...view,
        initialRowCount,
        countDraws: () => countBy(drawStamp.mock.calls, ([{ testID }]) => testID ?? ''),
      };
    }

    it('40줄 가운데 하나를 체크하면 끝낸 줄까지 모두 두고 그 줄만 다시 그린다', async () => {
      // Given
      const { httpClient, initialRowCount, countDraws } = await renderCountedRows();
      httpClient.patch.mockResolvedValue(
        ok({ message: 'ok', todo: createTodoDto({ id: 13, completed: true }) }),
      );

      // When
      await fireEvent.press(screen.getByTestId('todo-checkbox-13'));
      await act(deliverQueryNotifications);

      // Then
      expect(initialRowCount).toBe(40);
      expect(screen.getByTestId('todo-checkbox-13')).toBeChecked();
      expect(Object.keys(countDraws())).toEqual(['todo-checkbox-13']);
    });

    it('같은 내용을 다시 받으면 어느 줄도 다시 그리지 않는다', async () => {
      // Given
      const { queryClient, countDraws } = await renderCountedRows();
      const listKey = TODO_QUERY_KEYS.listByDate({ date: DATE });

      // When
      await act(async () => {
        // `structuredClone`은 Jest 바깥의 객체를 만들어 조회 캐시가 같은 내용으로 알아보지 못한다
        queryClient.setQueryData(listKey, cloneDeep(queryClient.getQueryData(listKey)));
        await deliverQueryNotifications();
      });

      // Then
      expect(countDraws()).toEqual({});
    });

    it('시간 표기가 아닌 설정이 바뀌면 어느 줄도 다시 그리지 않는다', async () => {
      // Given
      const { queryClient, countDraws } = await renderCountedRows();

      // When
      await act(async () => {
        queryClient.setQueryData(
          PREFERENCE_QUERY_KEYS.current(),
          createPreference({ timeFormat: 'TWELVE_HOUR', pushEnabled: false }),
        );
        await deliverQueryNotifications();
      });

      // Then
      expect(countDraws()).toEqual({});
    });
  });
});
