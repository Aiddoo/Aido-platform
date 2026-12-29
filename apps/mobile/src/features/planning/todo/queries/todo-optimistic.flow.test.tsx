import { reorderTodoSchema } from '@aido/api/contracts/todo/v1';
import { fail, ok } from '@src/core/errors/result';
import {
  createTodoCategorySummary,
  createTodoCategoryWithCount,
} from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import '@src/shared/i18n/init';
import { useReorderableList } from '@src/shared/hooks/use-reorderable-list';
import {
  createHttpClientStub,
  createPendingResponse,
  createTestQueryClient,
  createTestDi,
  deliverQueryNotifications,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen, renderScreenHook } from '@src/testing/render';
import { useMutation, useQuery } from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import { last, without } from 'es-toolkit';

import {
  createParentTodo,
  createSubTodo,
  createTodoListResult,
} from '../__tests__/sub-todo.fixtures';
import {
  createTodoApiError,
  createTodoDetails,
  createTodoDto,
  createTodoFormValues,
  createTodoItemResponseDto,
  createTodoListResponseDto,
  PLAIN_TODO_CREATION,
} from '../__tests__/todo.fixtures';
import {
  type DailyCompletionsResult,
  getCompletionMonthRange,
} from '../domains/daily-completions.model';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { TodoDetails } from '../domains/todo-details.model';
import type { TodoListResult } from '../domains/todo-list.model';
import type { Todo } from '../domains/todo.model';
import {
  useAddSubTodoMutationOptions,
  useReorderSubTodosMutationOptions,
  useToggleSubTodoMutationOptions,
  useUpdateSubTodoMutationOptions,
} from './sub-todo.mutations';
import { getOptimisticListDate } from './todo-cache';
import { TODO_QUERY_KEYS } from './todo-query-keys';
import {
  useCreateTodoMutationOptions,
  useReorderTodoMutationOptions,
  useToggleTodoMutationOptions,
} from './todo.mutations';
import { useGetTodosByDateQueryOptions } from './todo.queries';

const DAY_1 = createDateKey('2026-03-08');
const DAY_2 = createDateKey('2026-03-09');
const DAY_3 = createDateKey('2026-03-10');
const MONTH = createDateKey('2026-03-01');
const LIST_DAY_1 = TODO_QUERY_KEYS.listByDate({ date: DAY_1 });
const LIST_DAY_2 = TODO_QUERY_KEYS.listByDate({ date: DAY_2 });
const LIST_DAY_3 = TODO_QUERY_KEYS.listByDate({ date: DAY_3 });
const MONTH_COMPLETIONS = TODO_QUERY_KEYS.completionsByMonth({ month: MONTH });
const RED = '#FF0000';
const CATEGORY = createTodoCategorySummary({ color: RED });

const respondWith = (overrides: Parameters<typeof createTodoDto>[0]) =>
  createPendingResponse(ok({ message: 'ok', todo: createTodoDto(overrides) }));
const createCompletions = (totalTodos: number, completedTodos: number): DailyCompletionsResult => ({
  completions: [
    {
      date: DAY_1,
      totalTodos,
      completedTodos,
      isComplete: totalTodos > 0 && totalTodos === completedTodos,
      completionRate: totalTodos > 0 ? Math.round((completedTodos / totalTodos) * 100) : 0,
      categoryBreakdown: [{ categoryId: 1, color: RED, totalTodos, completedTodos }],
    },
  ],
  totalCompleteDays: totalTodos > 0 && totalTodos === completedTodos ? 1 : 0,
  dateRange: getCompletionMonthRange(MONTH),
});

async function renderMutations() {
  const httpClient = createHttpClientStub();
  const queryClient = createTestQueryClient();
  const current: { value: ReturnType<typeof useTodoMutations> | null } = { value: null };

  function Probe({
    onRender,
  }: {
    onRender: (mutations: ReturnType<typeof useTodoMutations>) => void;
  }) {
    onRender(useTodoMutations());
    return null;
  }

  await renderScreen(
    <Probe
      onRender={(mutations) => {
        current.value = mutations;
      }}
    />,
    { withLocalDate: true, di: createTestDi({ ports: { httpClient, queryClient } }) },
  );

  const mutations = () => {
    if (current.value == null) {
      throw new Error('Probe가 렌더되지 않았다');
    }
    return current.value;
  };
  const cachedTodo = (key: readonly unknown[], todoId = 1) =>
    queryClient.getQueryData<TodoListResult>(key)?.todos.find((todo) => todo.id === todoId);
  const isInvalidated = (key: readonly unknown[]) =>
    queryClient.getQueryState(key)?.isInvalidated === true;

  return { httpClient, queryClient, mutations, cachedTodo, isInvalidated };
}

function useTodoMutations() {
  return {
    addSubTodo: useMutation(useAddSubTodoMutationOptions()),
    updateSubTodo: useMutation(useUpdateSubTodoMutationOptions()),
    toggleSubTodo: useMutation(useToggleSubTodoMutationOptions()),
    reorderSubTodos: useMutation(useReorderSubTodosMutationOptions()),
    toggleTodo: useMutation(useToggleTodoMutationOptions()),
    reorderTodo: useMutation(useReorderTodoMutationOptions()),
    reorderTodoInOtherCategory: useMutation(useReorderTodoMutationOptions()),
    createTodo: useMutation(useCreateTodoMutationOptions()),
  };
}

/** 옮긴 자리를 저장해 두었다가 다시 물으면 그 순서로 주는 서버 */
function createReorderServer(initialIds: readonly number[]) {
  const httpClient = createHttpClientStub();
  let ids = [...initialIds];
  httpClient.get.mockImplementation(async () =>
    ok(createTodoListResponseDto({ items: ids.map((id) => createTodoDto({ id })) })),
  );
  httpClient.patch.mockImplementation(async (url, body) => {
    const movedId = Number(url.split('/')[2]);
    const { targetTodoId, position } = reorderTodoSchema.parse(body);
    const rest = without(ids, movedId);
    const targetIndex = rest.findIndex((id) => id === targetTodoId);
    ids = rest.toSpliced(position === 'before' ? targetIndex : targetIndex + 1, 0, movedId);
    return ok({ message: 'ok', todo: createTodoDto({ id: movedId }) });
  });

  return {
    httpClient,
    readIds: () => ids,
    disconnect: () => {
      httpClient.get.mockRejectedValue(new Error('offline'));
      httpClient.patch.mockRejectedValue(new Error('offline'));
    },
  };
}

/** 할 일 목록처럼 하루 조회, 순서 저장, 끌기 훅을 잇는다. 그릴 때마다 보인 순서를 남긴다 */
async function renderReorderableDay(ids: readonly number[]) {
  const server = createReorderServer(ids);
  const shownOrders: string[] = [];
  const { result } = await renderScreenHook(
    () => {
      const { data: list } = useQuery(useGetTodosByDateQueryOptions({ date: DAY_1 }));
      const reorderTodo = useMutation(useReorderTodoMutationOptions());
      const reorderableList = useReorderableList({
        items: list?.todos ?? [],
        isPending: reorderTodo.isPending,
        error: reorderTodo.error,
        getItemId: (todo) => todo.id,
        onReorder: ({ instruction: { movedId, targetId, position }, items }) => {
          reorderTodo.mutate({
            todoId: movedId,
            input: { targetTodoId: targetId, position },
            date: DAY_1,
            todoIds: items.map((todo) => todo.id),
          });
        },
      });
      const order = reorderableList.data.map((todo) => todo.id).join(',');
      if (order !== '' && last(shownOrders) !== order) {
        shownOrders.push(order);
      }
      return reorderableList;
    },
    {
      di: createTestDi({
        ports: { httpClient: server.httpClient, queryClient: createTestQueryClient() },
      }),
      withLocalDate: true,
    },
  );
  await act(deliverQueryNotifications);

  return { result, server, shownOrders };
}

const flush = () => act(deliverQueryNotifications);
/** 행과 상세의 진행 막대가 읽는 값 */
const progress = (todo: Todo | undefined) => todo && SubTodoPolicy.getSubTodoStats(todo.subTodos);

describe('useTodoMutations', () => {
  describe('하위 할 일 낙관적 갱신', () => {
    it('기간 밖에서 시작일 목록이 이미 풀렸어도 상세와 검색에서 즉시 풀린다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated } = await renderMutations();
      const item = createSubTodo({ id: 5, completed: true });
      const todo = createParentTodo({ startDate: DAY_1, endDate: DAY_2, subTodos: [item] });
      const date = getOptimisticListDate(todo, DAY_3);
      const detailKey = TODO_QUERY_KEYS.detail({ todoId: todo.id });
      const searchKey = TODO_QUERY_KEYS.search({ term: '테스트', sort: 'LATEST' });
      const unchecked = { ...item, completed: false };
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({ todos: [{ ...todo, subTodos: [unchecked] }] }),
      );
      await queryClient.invalidateQueries({ queryKey: LIST_DAY_1 });
      queryClient.setQueryData(detailKey, createTodoDetails({ todo }));
      queryClient.setQueryData(searchKey, {
        pages: [{ items: [todo], nextCursor: null }],
        pageParams: [undefined],
      });
      const saved = respondWith({ id: todo.id, items: [createTodoItemResponseDto(unchecked)] });
      httpClient.patch.mockReturnValue(saved.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: todo.id,
          subTodoId: item.id,
          isCompleted: false,
          date,
        });
      });

      const pendingDetail = queryClient.getQueryData(detailKey)?.todo.subTodos;
      const pendingSearch = queryClient.getQueryData(searchKey)?.pages[0]?.items[0]?.subTodos;
      const renamed = { ...todo, title: '새 제목' };
      queryClient.setQueryData(detailKey, createTodoDetails({ todo: renamed }));
      saved.settle();
      await flush();

      // Then
      expect(pendingDetail).toEqual([unchecked]);
      expect(pendingSearch).toEqual([unchecked]);
      expect(queryClient.getQueryData(detailKey)?.todo).toEqual({
        ...renamed,
        subTodos: [unchecked],
      });
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
      expect(isInvalidated(detailKey)).toBe(false);
      expect(isInvalidated(searchKey)).toBe(false);
      expect(httpClient.get).not.toHaveBeenCalled();
    });

    it('서버가 요청과 다르게 확정하면 해당 하위 항목의 완료만 응답과 맞춘다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const item = createSubTodo({ id: 5, title: '현재 제목', completed: true });
      const todo = createParentTodo({ startDate: DAY_1, subTodos: [item] });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      const saved = respondWith({
        items: [createTodoItemResponseDto(), createTodoItemResponseDto({ id: 5, completed: true })],
      });
      httpClient.patch.mockReturnValue(saved.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: todo.id,
          subTodoId: item.id,
          isCompleted: false,
          date: DAY_1,
        });
      });
      const pendingItems = cachedTodo(LIST_DAY_1)?.subTodos;
      saved.settle();
      await flush();

      // Then
      expect(pendingItems).toEqual([{ ...item, completed: false }]);
      expect(cachedTodo(LIST_DAY_1)).toEqual(todo);
    });

    it.each([
      { result: '성공', firstFailed: false, secondChecked: false },
      { result: '실패', firstFailed: true, secondChecked: true },
    ])('앞선 $result 응답이 뒤의 체크를 덮지 않는다', async (scenario) => {
      // Given
      const { firstFailed, secondChecked } = scenario;
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const item = createSubTodo({ id: 5 });
      const todo = createParentTodo({ startDate: DAY_1, subTodos: [item] });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      const first = firstFailed
        ? createPendingResponse(fail(createTodoApiError()))
        : respondWith({ items: [createTodoItemResponseDto({ ...item, completed: true })] });
      const saved = { ...item, completed: secondChecked };
      const second = respondWith({ items: [createTodoItemResponseDto(saved)] });
      httpClient.patch.mockReturnValueOnce(first.response).mockReturnValueOnce(second.response);
      const target = { todoId: todo.id, subTodoId: item.id, date: DAY_1 };
      await act(async () => {
        mutations().toggleSubTodo.mutate({ ...target, isCompleted: true });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({ ...target, isCompleted: secondChecked });
      });

      // When
      second.settle();
      await flush();
      first.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.subTodos).toEqual([saved]);
    });

    it('실패하면 완료였던 목록은 유지하고 미완료였던 상세만 되돌린다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const subTodo = createSubTodo({ id: 5, completed: true });
      const todo = createParentTodo({ startDate: DAY_1, subTodos: [subTodo] });
      const detailKey = TODO_QUERY_KEYS.detail({ todoId: todo.id });
      const detail = { ...todo, subTodos: [{ ...subTodo, completed: false }] };
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      queryClient.setQueryData(detailKey, createTodoDetails({ todo: detail }));
      const failed = createPendingResponse(fail(createTodoApiError()));
      httpClient.patch.mockReturnValue(failed.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: todo.id,
          subTodoId: subTodo.id,
          isCompleted: true,
          date: DAY_1,
        });
      });
      const whileSaving = queryClient.getQueryData(detailKey)?.todo;
      failed.settle();
      await flush();

      // Then
      expect(whileSaving).toEqual(todo);
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 1, completed: 1 });
      expect(queryClient.getQueryData(detailKey)?.todo).toEqual(detail);
    });

    it('여러 날 할 일은 시작일이 아니라 보고 있는 날짜 목록에 첫 항목이 바로 들어간다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const multiDay = createParentTodo({ startDate: DAY_1, endDate: DAY_3 });
      queryClient.setQueryData(LIST_DAY_2, createTodoListResult({ todos: [multiDay] }));
      const response = respondWith({ id: 1 });
      httpClient.post.mockReturnValue(response.response);

      // When
      await act(async () => {
        mutations().addSubTodo.mutate({ todoId: 1, title: '첫 항목', date: DAY_2 });
      });

      // Then
      expect(progress(cachedTodo(LIST_DAY_2))).toEqual({ total: 1, completed: 0 });
      response.settle();
      await flush();
    });

    it('완료한 할 일에 항목을 더하면 바로 미완료가 되고 달력도 함께 맞는다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({ todos: [createParentTodo({ startDate: DAY_1, completed: true })] }),
      );
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(1, 1));
      const response = respondWith({ id: 1 });
      httpClient.post.mockReturnValue(response.response);

      // When
      await act(async () => {
        mutations().addSubTodo.mutate({ todoId: 1, title: '새 항목', date: DAY_1 });
      });

      // Then
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(false);
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 1, completed: 0 });
      expect(
        queryClient.getQueryData<DailyCompletionsResult>(MONTH_COMPLETIONS)?.completions[0],
      ).toEqual(expect.objectContaining({ completedTodos: 0, isComplete: false }));
      response.settle();
      await flush();
    });

    it('완료한 할 일에 더하기가 실패하면 완료로 되돌아간다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({ todos: [createParentTodo({ startDate: DAY_1, completed: true })] }),
      );
      httpClient.post.mockRejectedValue(new Error('network'));

      // When
      await act(async () => {
        await mutations()
          .addSubTodo.mutateAsync({ todoId: 1, title: '새 항목', date: DAY_1 })
          .catch(() => undefined);
      });

      // Then
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(true);
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 0, completed: 0 });
    });

    it.each([
      {
        order: 'A 실패 → B 성공',
        a: 'fail',
        b: 'ok',
        isAFirst: true,
        afterFirst: false,
        last: false,
      },
      {
        order: 'B 실패 → A 성공',
        a: 'ok',
        b: 'fail',
        isAFirst: false,
        afterFirst: false,
        last: false,
      },
      {
        order: 'B 실패 → A 실패',
        a: 'fail',
        b: 'fail',
        isAFirst: false,
        afterFirst: false,
        last: true,
      },
    ] as const)(
      '완료한 할 일에 A·B를 연달아 더하고 $order 순으로 끝나면 완료는 $afterFirst → $last다',
      async ({ a, b, isAFirst, afterFirst, last }) => {
        // Given
        const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
        queryClient.setQueryData(
          LIST_DAY_1,
          createTodoListResult({
            todos: [createParentTodo({ startDate: DAY_1, completed: true })],
          }),
        );
        const respond = (result: 'ok' | 'fail') =>
          result === 'ok'
            ? respondWith({ id: 1 })
            : createPendingResponse(fail(createTodoApiError()));
        const addA = respond(a);
        const addB = respond(b);
        httpClient.post.mockReturnValueOnce(addA.response).mockReturnValueOnce(addB.response);
        await act(async () => {
          mutations().addSubTodo.mutate({ todoId: 1, title: 'A', date: DAY_1 });
        });
        await act(async () => {
          mutations().addSubTodo.mutate({ todoId: 1, title: 'B', date: DAY_1 });
        });
        const [first, second] = isAFirst ? [addA, addB] : [addB, addA];

        // When
        first.settle();
        await flush();
        const completedAfterFirst = cachedTodo(LIST_DAY_1)?.completed;
        second.settle();
        await flush();

        // Then
        expect(completedAfterFirst).toBe(afterFirst);
        expect(cachedTodo(LIST_DAY_1)?.completed).toBe(last);
      },
    );

    it('응답이 오면 임시 id를 서버 id로 바꿔 다시 받기 전에도 행을 누를 수 있다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({ todos: [createParentTodo({ startDate: DAY_1 })] }),
      );
      httpClient.post.mockResolvedValue(
        ok({
          message: 'ok',
          todo: createTodoDto({
            id: 1,
            items: [
              {
                id: 77,
                title: '첫 항목',
                completed: false,
                sortOrder: 0,
                createdAt: '2026-03-08T00:00:00.000Z',
                updatedAt: '2026-03-08T00:00:00.000Z',
              },
            ],
            itemStats: { total: 1, completed: 0 },
          }),
        }),
      );

      // When
      await act(async () => {
        await mutations().addSubTodo.mutateAsync({ todoId: 1, title: '첫 항목', date: DAY_1 });
      });

      // Then
      expect(cachedTodo(LIST_DAY_1)?.subTodos.map((subTodo) => subTodo.id)).toEqual([77]);
    });

    it('추가가 실패하면 그 임시 항목만 빠지고 함께 체크한 다른 항목은 유지된다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5 })],
            }),
          ],
        }),
      );
      const failedAdd = createPendingResponse(fail(createTodoApiError()));
      const pendingToggle = respondWith({ id: 1 });
      httpClient.post.mockReturnValue(failedAdd.response);
      httpClient.patch.mockReturnValue(pendingToggle.response);
      await act(async () => {
        mutations().addSubTodo.mutate({ todoId: 1, title: '실패할 항목', date: DAY_1 });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // When
      failedAdd.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.subTodos).toEqual([
        expect.objectContaining({ id: 5, completed: true }),
      ]);
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 1, completed: 1 });
      pendingToggle.settle();
      await flush();
    });

    it('연달아 체크하면 앞 응답으로 다시 받지 않아 뒤 체크가 되돌아가지 않고 마지막에 한 번 맞춘다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated, cachedTodo } =
        await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5 }), createSubTodo({ id: 6 })],
            }),
          ],
        }),
      );
      const first = respondWith({ id: 1 });
      const second = respondWith({ id: 1 });
      httpClient.patch.mockReturnValueOnce(first.response).mockReturnValueOnce(second.response);
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 6,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // When
      first.settle();
      await flush();

      // Then
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 2, completed: 2 });
      expect(httpClient.get).not.toHaveBeenCalled();

      // When
      second.settle();
      await flush();

      // Then
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
    });

    it('할 일 체크가 진행 중이면 하위 항목 응답으로 목록을 다시 받지 않고, 체크가 끝날 때 달력까지 맞춘다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated, cachedTodo } =
        await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5 })],
            }),
            createParentTodo({ id: 2, startDate: DAY_1 }),
          ],
        }),
      );
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(2, 0));
      const subToggle = respondWith({ id: 1 });
      const todoToggle = respondWith({ id: 2 });
      httpClient.patch
        .mockReturnValueOnce(todoToggle.response)
        .mockReturnValueOnce(subToggle.response);
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: 2, body: { completed: true }, date: DAY_1 });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // When
      subToggle.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1, 2)?.completed).toBe(true);
      expect(httpClient.get).not.toHaveBeenCalled();

      // When
      todoToggle.settle();
      await flush();

      // Then
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
      expect(isInvalidated(MONTH_COMPLETIONS)).toBe(true);
    });

    it('하위 항목을 바꾸면 다른 날짜 목록에 남은 같은 할 일도 낡은 값으로 표시한다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated } = await renderMutations();
      const multiDay = createParentTodo({
        startDate: DAY_1,
        endDate: DAY_3,
        subTodos: [createSubTodo({ id: 5 })],
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [multiDay] }));
      queryClient.setQueryData(LIST_DAY_2, createTodoListResult({ todos: [multiDay] }));
      httpClient.patch.mockResolvedValue(ok({ message: 'ok', todo: createTodoDto({ id: 1 }) }));

      // When
      await act(async () => {
        await mutations().toggleSubTodo.mutateAsync({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_2,
        });
      });

      // Then
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
    });

    it('진행 중이던 재조회 응답이 늦게 와도 낙관적 값을 덮지 않는다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const todo = createParentTodo({
        startDate: DAY_1,
        subTodos: [createSubTodo({ id: 5 })],
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      const staleRefetch = createPendingResponse(createTodoListResult({ todos: [todo] }));
      queryClient
        .query({ queryKey: LIST_DAY_1, queryFn: () => staleRefetch.response })
        .catch(() => undefined);
      const pending = respondWith({ id: 1 });
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });
      staleRefetch.settle();
      await flush();

      // Then
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 1, completed: 1 });
      pending.settle();
      await flush();
    });

    it('제목 수정이 실패하면 제목만 돌아오고 같은 할 일의 다른 변경은 지킨다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5, title: '이전' }), createSubTodo({ id: 6 })],
            }),
          ],
        }),
      );
      const failedTitle = createPendingResponse(fail(createTodoApiError()));
      const pendingToggle = respondWith({ id: 1 });
      httpClient.patch
        .mockReturnValueOnce(failedTitle.response)
        .mockReturnValueOnce(pendingToggle.response);
      await act(async () => {
        mutations().updateSubTodo.mutate({ todoId: 1, subTodoId: 5, title: '이후', date: DAY_1 });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 6,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // When
      failedTitle.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.subTodos).toEqual([
        expect.objectContaining({ id: 5, title: '이전' }),
        expect.objectContaining({ id: 6, completed: true }),
      ]);
      pendingToggle.settle();
      await flush();
    });

    it('모두 체크해도 부모 할 일 완료는 그대로다(서버 규칙과 같다)', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5 })],
            }),
          ],
        }),
      );
      const pending = respondWith({ id: 1 });
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // Then
      expect(progress(cachedTodo(LIST_DAY_1))).toEqual({ total: 1, completed: 1 });
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(false);
      pending.settle();
      await flush();
    });

    it('순서 변경이 실패하면 순서만 돌아오고 진행 중인 체크는 지킨다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({
              startDate: DAY_1,
              subTodos: [createSubTodo({ id: 5 }), createSubTodo({ id: 6 })],
            }),
          ],
        }),
      );
      const failedReorder = createPendingResponse(fail(createTodoApiError()));
      const pendingToggle = respondWith({ id: 1 });
      httpClient.patch
        .mockReturnValueOnce(failedReorder.response)
        .mockReturnValueOnce(pendingToggle.response);
      await act(async () => {
        mutations().reorderSubTodos.mutate({ todoId: 1, subTodoIds: [6, 5], date: DAY_1 });
      });
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 6,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // When
      failedReorder.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.subTodos).toEqual([
        expect.objectContaining({ id: 5, completed: false }),
        expect.objectContaining({ id: 6, completed: true }),
      ]);
      pendingToggle.settle();
      await flush();
    });
  });

  describe('할 일 순서', () => {
    const STUDY = createTodoCategorySummary({ id: 2, name: '공부', color: RED });
    const DAY_TODOS = [
      createParentTodo({ id: 1, category: CATEGORY, startDate: DAY_1 }),
      createParentTodo({ id: 11, category: STUDY, startDate: DAY_1 }),
      createParentTodo({ id: 2, category: CATEGORY, startDate: DAY_1 }),
      createParentTodo({ id: 12, category: STUDY, startDate: DAY_1 }),
    ];
    const moveSecondToTop = {
      todoId: 2,
      input: { targetTodoId: 1, position: 'before' as const },
      date: DAY_1,
      todoIds: [2, 1],
    };

    async function renderDay() {
      const view = await renderMutations();
      view.queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: DAY_TODOS }));
      const readIds = () =>
        view.queryClient.getQueryData<TodoListResult>(LIST_DAY_1)?.todos.map(({ id }) => id);

      return { ...view, readIds };
    }

    it('저장을 기다리지 않고 바로 바뀌고 실패하면 원래 순서로 돌아온다', async () => {
      // Given
      const { httpClient, mutations, readIds } = await renderDay();
      const failed = createPendingResponse(fail(createTodoApiError()));
      httpClient.patch.mockReturnValue(failed.response);

      // When
      await act(async () => {
        mutations().reorderTodo.mutate(moveSecondToTop);
      });
      const idsWhileSaving = readIds();
      failed.settle();
      await flush();

      // Then
      expect(idsWhileSaving).toEqual([2, 11, 1, 12]);
      expect(readIds()).toEqual([1, 11, 2, 12]);
    });

    it('실패해도 저장하는 동안 다른 카테고리에서 옮긴 순서와 체크는 남는다', async () => {
      // Given
      const { httpClient, mutations, cachedTodo, readIds } = await renderDay();
      const failed = createPendingResponse(fail(createTodoApiError()));
      const savedOther = respondWith({ id: 12 });
      const savedCheck = respondWith({ id: 2, completed: true });
      httpClient.patch
        .mockReturnValueOnce(failed.response)
        .mockReturnValueOnce(savedOther.response)
        .mockReturnValueOnce(savedCheck.response);
      await act(async () => {
        mutations().reorderTodo.mutate(moveSecondToTop);
      });
      await act(async () => {
        mutations().reorderTodoInOtherCategory.mutate({
          todoId: 12,
          input: { targetTodoId: 11, position: 'before' },
          date: DAY_1,
          todoIds: [12, 11],
        });
        mutations().toggleTodo.mutate({ todoId: 2, body: { completed: true }, date: DAY_1 });
      });

      // When
      failed.settle();
      await flush();

      // Then
      expect(readIds()).toEqual([1, 12, 2, 11]);
      expect(cachedTodo(LIST_DAY_1, 2)?.completed).toBe(true);
      savedOther.settle();
      savedCheck.settle();
      await flush();
    });

    it('연달아 옮기면 화면이 옛 순서로 돌아가지 않고 마지막 순서가 서버와 같다', async () => {
      // Given
      const { result, server, shownOrders } = await renderReorderableDay([1, 2, 3]);

      // When
      await act(async () => {
        result.current.onReorder({ from: 2, to: 0 });
        await deliverQueryNotifications();
      });
      await act(async () => {
        result.current.onReorder({ from: 1, to: 2 });
        await deliverQueryNotifications();
      });

      // Then
      expect(server.readIds()).toEqual([3, 2, 1]);
      expect(shownOrders).toEqual(['1,2,3', '3,1,2', '3,2,1']);
      expect(result.current.dragEnabled).toBe(true);
    });

    it('연결이 끊겨 저장하지도 다시 받지도 못하면 원래 순서로 돌아오고 다시 옮길 수 있다', async () => {
      // Given
      const { result, server, shownOrders } = await renderReorderableDay([1, 2, 3]);
      server.disconnect();

      // When
      await act(async () => {
        result.current.onReorder({ from: 2, to: 0 });
        await deliverQueryNotifications();
      });

      // Then
      expect(shownOrders).toEqual(['1,2,3', '3,1,2', '1,2,3']);
      expect(result.current.dragEnabled).toBe(true);
    });
  });

  describe('할 일 낙관적 갱신', () => {
    it('목록이 이미 응답과 같아도 상세와 검색에는 서버가 확정한 완료만 반영한다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated } = await renderMutations();
      const todo = createParentTodo({ startDate: DAY_1, title: '아침 운동', completed: true });
      const detailKey = TODO_QUERY_KEYS.detail({ todoId: todo.id });
      const searchKey = TODO_QUERY_KEYS.search({ term: '운동', sort: 'LATEST' });
      const unchecked = { ...todo, completed: false };
      const overviewKey = TODO_QUERY_KEYS.overview();
      queryClient.setQueryData(overviewKey, {
        hasTodo: true,
        hasCompletedTodo: false,
        hasActiveRepeat: false,
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [unchecked] }));
      queryClient.setQueryData(detailKey, createTodoDetails({ todo }));
      queryClient.setQueryData(searchKey, {
        pages: [{ items: [todo], nextCursor: null }],
        pageParams: [undefined],
      });
      const saved = respondWith({ id: todo.id, completed: true });
      httpClient.patch.mockReturnValue(saved.response);

      // When
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed: false }, date: DAY_1 });
      });

      const pendingDetail = queryClient.getQueryData(detailKey)?.todo;
      const pendingSearch = queryClient.getQueryData(searchKey)?.pages[0]?.items;
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      saved.settle();
      await flush();

      // Then
      expect(pendingDetail).toEqual(unchecked);
      expect(pendingSearch).toEqual([unchecked]);
      expect(queryClient.getQueryData(detailKey)?.todo).toEqual(todo);
      expect(queryClient.getQueryData(searchKey)?.pages[0]?.items).toEqual([todo]);
      expect(queryClient.getQueryData(overviewKey)?.hasCompletedTodo).toBe(true);
      expect(isInvalidated(overviewKey)).toBe(false);
      expect(isInvalidated(searchKey)).toBe(false);
      expect(isInvalidated(LIST_DAY_1)).toBe(false);
    });

    it.each([true, false])(
      '이미 완료 여부가 %s인 할 일에 같은 요청이 실패해도 반대로 바뀌지 않는다',
      async (completed) => {
        // Given
        const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
        const todo = createParentTodo({ startDate: DAY_1, completed });
        queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
        httpClient.patch.mockResolvedValue(fail(createTodoApiError()));

        // When
        await act(async () => {
          mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed }, date: DAY_1 });
        });
        await flush();

        // Then
        expect(cachedTodo(LIST_DAY_1)?.completed).toBe(completed);
      },
    );

    it.each([
      { secondValue: true, firstFailsLast: false },
      { secondValue: false, firstFailsLast: false },
      { secondValue: false, firstFailsLast: true },
    ])(
      '연달아 체크한 요청이 모두 실패하면 화면마다 원래 값으로 돌아온다 (두 번째 $secondValue, 첫 실패가 나중 $firstFailsLast)',
      async ({ secondValue, firstFailsLast }) => {
        // Given
        const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
        const todo = createParentTodo({ startDate: DAY_1, completed: false });
        const detailKey = TODO_QUERY_KEYS.detail({ todoId: todo.id });
        queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
        queryClient.setQueryData(
          detailKey,
          createTodoDetails({ todo: { ...todo, completed: true } }),
        );
        queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(1, 0));
        const first = createPendingResponse(fail(createTodoApiError()));
        const second = createPendingResponse(fail(createTodoApiError()));
        httpClient.patch.mockReturnValueOnce(first.response).mockReturnValueOnce(second.response);
        const check = (completed: boolean) =>
          mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed }, date: DAY_1 });
        await act(async () => {
          check(true);
        });
        await act(async () => {
          check(secondValue);
        });

        // When
        (firstFailsLast ? second : first).settle();
        await flush();
        const pending = cachedTodo(LIST_DAY_1)?.completed;
        (firstFailsLast ? first : second).settle();
        await flush();

        // Then
        expect(pending).toBe(firstFailsLast || secondValue);
        expect(cachedTodo(LIST_DAY_1)?.completed).toBe(false);
        expect(queryClient.getQueryData(detailKey)?.todo.completed).toBe(true);
        expect(queryClient.getQueryData(MONTH_COMPLETIONS)?.completions[0]?.completedTodos).toBe(0);
      },
    );

    it('완료가 확정돼도 다른 변경이 예약한 반복 유무 재조회를 지우지 않는다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated } = await renderMutations();
      const todo = createParentTodo({ startDate: DAY_1 });
      const overview = TODO_QUERY_KEYS.overview();
      queryClient.setQueryData(overview, {
        hasTodo: true,
        hasCompletedTodo: false,
        hasActiveRepeat: true,
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      const saved = respondWith({ id: todo.id, completed: true });
      httpClient.patch.mockReturnValue(saved.response);
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed: true }, date: DAY_1 });
      });

      // When
      await queryClient.invalidateQueries({ queryKey: overview, refetchType: 'none' });
      saved.settle();
      await flush();

      // Then
      expect(queryClient.getQueryData(overview)?.hasCompletedTodo).toBe(true);
      expect(isInvalidated(overview)).toBe(true);
    });

    it('처음 체크만 저장되고 다음 체크가 실패하면 완료 유무를 다시 읽는다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo, isInvalidated } =
        await renderMutations();
      const todo = createParentTodo({ startDate: DAY_1, completed: false });
      const overviewKey = TODO_QUERY_KEYS.overview();
      queryClient.setQueryData(overviewKey, {
        hasTodo: true,
        hasCompletedTodo: false,
        hasActiveRepeat: false,
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      const first = respondWith({ id: todo.id, completed: true });
      const second = createPendingResponse(fail(createTodoApiError()));
      httpClient.patch.mockReturnValueOnce(first.response).mockReturnValueOnce(second.response);
      const check = () =>
        mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed: true }, date: DAY_1 });
      await act(async () => {
        check();
      });
      await act(async () => {
        check();
      });

      // When
      first.settle();
      await flush();
      second.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(true);
      expect(isInvalidated(overviewKey)).toBe(true);
    });

    it('두 화면이 함께 체크하고 뒤의 체크가 먼저 성공하면 앞선 실패로 취소하지 않는다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo, isInvalidated } =
        await renderMutations();
      const todo = createParentTodo({ startDate: DAY_1 });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(1, 0));
      const first = createPendingResponse(fail(createTodoApiError()));
      const second = respondWith({ id: todo.id, completed: true });
      httpClient.patch.mockReturnValueOnce(first.response).mockReturnValueOnce(second.response);
      const check = () =>
        mutations().toggleTodo.mutate({ todoId: todo.id, body: { completed: true }, date: DAY_1 });
      await act(async () => {
        check();
      });
      await act(async () => {
        check();
      });

      // When
      second.settle();
      await flush();
      first.settle();
      await flush();

      // Then
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(true);
      expect(queryClient.getQueryData(MONTH_COMPLETIONS)?.completions[0]?.completedTodos).toBe(1);
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
    });

    it('체크하면 달력의 그날 숫자가 바로 바뀌고 실패하면 돌아온다', async () => {
      // Given
      const { httpClient, queryClient, mutations } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({ todos: [createParentTodo({ startDate: DAY_1 })] }),
      );
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(1, 0));
      const failed = createPendingResponse(fail(createTodoApiError()));
      httpClient.patch.mockReturnValue(failed.response);
      const completions = () => queryClient.getQueryData<DailyCompletionsResult>(MONTH_COMPLETIONS);

      // When
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: 1, body: { completed: true }, date: DAY_1 });
      });

      // Then
      expect(completions()?.completions[0]).toEqual(
        expect.objectContaining({ completedTodos: 1, isComplete: true, completionRate: 100 }),
      );
      expect(completions()?.totalCompleteDays).toBe(1);

      // When
      failed.settle();
      await flush();

      // Then
      expect(completions()?.completions[0]).toEqual(
        expect.objectContaining({ completedTodos: 0, isComplete: false, completionRate: 0 }),
      );
      expect(completions()?.totalCompleteDays).toBe(0);
    });

    it('달력 숫자는 그날 목록처럼 기간 안의 여러 날 할 일도 센다', async () => {
      // Given
      const { httpClient, queryClient, mutations } = await renderMutations();
      queryClient.setQueryData(
        LIST_DAY_1,
        createTodoListResult({
          todos: [
            createParentTodo({ startDate: DAY_1 }),
            createParentTodo({ id: 2, startDate: createDateKey('2026-03-07'), endDate: DAY_1 }),
          ],
        }),
      );
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(1, 0));
      const pending = respondWith({ id: 1 });
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: 1, body: { completed: true }, date: DAY_1 });
      });

      // Then
      expect(
        queryClient.getQueryData<DailyCompletionsResult>(MONTH_COMPLETIONS)?.completions[0],
      ).toEqual(expect.objectContaining({ totalTodos: 2, completedTodos: 1, isComplete: false }));
      pending.settle();
      await flush();
    });

    it('반복 할 일을 체크해도 반복 규칙 칸은 그대로고 그 회차만 바뀐다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo } = await renderMutations();
      const occurrence = createParentTodo({
        startDate: DAY_1,
        recurrenceGroupId: 'series-1',
        repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
      });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [occurrence] }));
      queryClient.setQueryData(
        LIST_DAY_2,
        createTodoListResult({ todos: [{ ...occurrence, id: 2, startDate: DAY_2 }] }),
      );
      const pending = respondWith({ id: 1 });
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await act(async () => {
        mutations().toggleTodo.mutate({ todoId: 1, body: { completed: true }, date: DAY_1 });
      });

      // Then
      expect(cachedTodo(LIST_DAY_1)?.repeat).toEqual(occurrence.repeat);
      expect(cachedTodo(LIST_DAY_1)?.completed).toBe(true);
      expect(cachedTodo(LIST_DAY_2, 2)?.completed).toBe(false);
      pending.settle();
      await flush();
    });

    it('체크와 하위 항목 변경은 열린 상세 화면 숫자에도 바로 보인다', async () => {
      // Given
      const { httpClient, queryClient, mutations } = await renderMutations();
      const todo = createParentTodo({
        startDate: DAY_1,
        subTodos: [createSubTodo({ id: 5 })],
      });
      const detailsKey = TODO_QUERY_KEYS.detail({ todoId: 1 });
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [todo] }));
      queryClient.setQueryData<TodoDetails>(detailsKey, {
        todo,
        owner: { id: 'u', name: null, profileImage: null },
        permissions: { canEdit: true, canComment: true, canThank: false },
        nudgeAvailability: null,
        metrics: { viewCount: 0, commentCount: 0 },
      });
      const pending = respondWith({ id: 1 });
      httpClient.patch.mockReturnValue(pending.response);

      // When
      await act(async () => {
        mutations().toggleSubTodo.mutate({
          todoId: 1,
          subTodoId: 5,
          isCompleted: true,
          date: DAY_1,
        });
      });

      // Then
      expect(progress(queryClient.getQueryData<TodoDetails>(detailsKey)?.todo)).toEqual({
        total: 1,
        completed: 1,
      });
      pending.settle();
      await flush();
    });

    it('만들면 임시 행과 달력 숫자가 바로 늘고 실패하면 행이 빠지고 서버 값으로 다시 맞춘다', async () => {
      // Given
      const { httpClient, queryClient, mutations, isInvalidated } = await renderMutations();
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult());
      queryClient.setQueryData(MONTH_COMPLETIONS, createCompletions(0, 0));
      queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
        categories: [createTodoCategoryWithCount(CATEGORY)],
      });
      const failed = createPendingResponse(fail(createTodoApiError()));
      httpClient.post.mockReturnValue(failed.response);
      const todos = () => queryClient.getQueryData<TodoListResult>(LIST_DAY_1)?.todos;

      // When
      await act(async () => {
        mutations()
          .createTodo.mutateAsync({
            ...PLAIN_TODO_CREATION,
            values: createTodoFormValues({
              title: '새 할 일',
              startDate: DAY_1,
              endDate: DAY_3,
              categoryId: CATEGORY.id,
            }),
          })
          .catch(() => undefined);
      });

      // Then
      expect(todos()).toHaveLength(1);
      expect(todos()?.[0]?.endDate).toBe(DAY_3);
      expect(
        queryClient.getQueryData<DailyCompletionsResult>(MONTH_COMPLETIONS)?.completions[0]
          ?.totalTodos,
      ).toBe(1);

      // When
      failed.settle();
      await flush();

      // Then
      expect(todos()).toHaveLength(0);
      expect(
        queryClient.getQueryData<DailyCompletionsResult>(MONTH_COMPLETIONS)?.completions[0]
          ?.totalTodos ?? 0,
      ).toBe(0);
      expect(isInvalidated(LIST_DAY_1)).toBe(true);
    });

    it('만든 응답이 오면 임시 행을 서버 행으로 바꾸고 여러 날 목록도 낡은 값으로 표시한다', async () => {
      // Given
      const { httpClient, queryClient, mutations, cachedTodo, isInvalidated } =
        await renderMutations();
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult());
      queryClient.setQueryData(LIST_DAY_3, createTodoListResult());
      queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
        categories: [createTodoCategoryWithCount(CATEGORY)],
      });
      httpClient.post.mockResolvedValue(
        ok({ message: 'ok', todo: createTodoDto({ id: 501, startDate: DAY_1, endDate: DAY_3 }) }),
      );

      // When
      await act(async () => {
        await mutations().createTodo.mutateAsync({
          ...PLAIN_TODO_CREATION,
          values: createTodoFormValues({
            title: '새 할 일',
            startDate: DAY_1,
            endDate: DAY_3,
            categoryId: CATEGORY.id,
          }),
        });
      });

      // Then
      expect(cachedTodo(LIST_DAY_1, 501)).toBeDefined();
      expect(queryClient.getQueryData<TodoListResult>(LIST_DAY_1)?.todos).toHaveLength(1);
      expect(isInvalidated(LIST_DAY_3)).toBe(true);
    });

    it('만드는 동안의 임시 행도 서버 응답도 고른 벽시계를 그대로 보여 준다', async () => {
      // Given
      const { httpClient, queryClient, mutations } = await renderMutations();
      queryClient.setQueryData(LIST_DAY_1, createTodoListResult());
      queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
        categories: [createTodoCategoryWithCount(CATEGORY)],
      });
      const pending = createPendingResponse(
        ok({
          message: 'ok',
          todo: createTodoDto({
            id: 502,
            startDate: DAY_1,
            scheduledTime: '2026-03-08T01:00:00.000Z',
            scheduledLocalTime: '10:00',
          }),
        }),
      );
      httpClient.post.mockReturnValue(pending.response);
      const firstTodo = () => queryClient.getQueryData<TodoListResult>(LIST_DAY_1)?.todos[0];

      // When
      await act(async () => {
        mutations()
          .createTodo.mutateAsync({
            ...PLAIN_TODO_CREATION,
            values: createTodoFormValues({
              title: '새 할 일',
              startDate: DAY_1,
              scheduledTime: '10:00',
              isAllDay: false,
              categoryId: CATEGORY.id,
            }),
          })
          .catch(() => undefined);
      });
      const optimisticTime = firstTodo()?.localTime;
      pending.settle();
      await flush();

      // Then
      expect(optimisticTime).toBe('10:00');
      expect(firstTodo()).toMatchObject({ id: 502, localTime: '10:00' });
    });
  });
});
