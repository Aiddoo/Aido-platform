import { ok } from '@src/core/errors/result';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import { NetworkError } from '@src/shared/errors';
import { createHttpClientStub, createTestDi, createTestQueryClient } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { noop } from 'es-toolkit';

import {
  createParentTodo,
  createSubTodo,
  createTodoListResult,
} from '../__tests__/sub-todo.fixtures';
import { getCompletionMonthRange } from '../domains/daily-completions.model';
import type { Todo } from '../domains/todo.model';
import { TODO_QUERY_KEYS } from './todo-query-keys';

const DAY_1 = createDateKey('2026-03-08');
const DAY_2 = createDateKey('2026-03-09');
const DAY_3 = createDateKey('2026-03-10');
const LIST_DAY_1 = TODO_QUERY_KEYS.listByDate({ date: DAY_1 });
const LIST_DAY_2 = TODO_QUERY_KEYS.listByDate({ date: DAY_2 });
const MONTH_KEY = TODO_QUERY_KEYS.completionsByMonth({ month: createDateKey('2026-03-01') });
const SEARCH_KEY = TODO_QUERY_KEYS.search({ term: '짐', sort: 'LATEST' });

const FIRST_ITEM = createSubTodo({ id: 11 });
const MIDDLE_ITEM = createSubTodo({ id: 12 });
const LAST_ITEM = createSubTodo({ id: 13 });
const MULTI_DAY = createParentTodo({
  id: 1,
  startDate: DAY_1,
  endDate: DAY_3,
  subTodos: [FIRST_ITEM, MIDDLE_ITEM, LAST_ITEM],
});
const DAY_1_TODO = createParentTodo({ id: 2, startDate: DAY_1 });
const DAY_2_TODO = createParentTodo({ id: 3, startDate: DAY_2, completed: true });

function createDeletion() {
  const httpClient = createHttpClientStub();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
  });
  const summary = (date: string, totalTodos: number, completedTodos: number) => ({
    date: createDateKey(date),
    totalTodos,
    completedTodos,
    isComplete: false,
    completionRate: 0,
    categoryBreakdown: [
      {
        categoryId: MULTI_DAY.category.id,
        color: MULTI_DAY.category.color,
        totalTodos,
        completedTodos,
      },
    ],
  });
  queryClient.setQueryData(LIST_DAY_1, createTodoListResult({ todos: [MULTI_DAY, DAY_1_TODO] }));
  queryClient.setQueryData(LIST_DAY_2, createTodoListResult({ todos: [DAY_2_TODO, MULTI_DAY] }));
  queryClient.setQueryData(MONTH_KEY, {
    completions: [summary(DAY_1, 2, 0), summary(DAY_2, 2, 1), summary(DAY_3, 1, 0)],
    totalCompleteDays: 0,
    dateRange: getCompletionMonthRange(createDateKey('2026-03-01')),
  });
  queryClient.setQueryData(SEARCH_KEY, {
    pages: [
      {
        items: [DAY_1_TODO, MULTI_DAY],
        nextCursor: null,
      },
    ],
    pageParams: [undefined],
  });
  const { todoDeletionSession } = createTestDi({ ports: { httpClient, queryClient } });
  const undo = { current: noop };
  todoDeletionSession.subscribe((event) => {
    if (event.type === 'held') {
      undo.current = event.undo;
    }
  });
  const getIds = (key: typeof LIST_DAY_1) =>
    queryClient.getQueryData(key)?.todos.map((todo) => todo.id);

  return {
    httpClient,
    queryClient,
    session: todoDeletionSession,
    undo: () => undo.current(),
    getShown: () => ({
      day1: getIds(LIST_DAY_1),
      day2: getIds(LIST_DAY_2),
      search: queryClient
        .getQueryData(SEARCH_KEY)
        ?.pages.flatMap((page) => page.items.map((todo) => todo.id)),
      totals: queryClient
        .getQueryData(MONTH_KEY)
        ?.completions.map(({ date, totalTodos }) => [date, totalTodos]),
    }),
  };
}

describe('기다리는 할 일 삭제와 조회 캐시', () => {
  it('여러 날 할 일을 지우면 걸친 모든 날짜 목록·검색 결과·달력 숫자에서 바로 빠진다', () => {
    // Given
    const { session, getShown } = createDeletion();

    // When
    session.hold({ kind: 'todo', todo: MULTI_DAY }, { holdMs: MINUTE_MS });

    // Then
    expect(getShown()).toEqual({
      day1: [2],
      day2: [3],
      search: [2],
      totals: [
        [DAY_1, 1],
        [DAY_2, 1],
      ],
    });
    session.dispose();
  });

  it('되돌리면 목록의 원래 자리와 달력 숫자가 돌아오고 검색 결과는 다시 받을 값이 된다', () => {
    // Given
    const { session, queryClient, getShown, undo } = createDeletion();
    session.hold({ kind: 'todo', todo: MULTI_DAY }, { holdMs: MINUTE_MS });

    // When
    undo();

    // Then
    expect(getShown()).toMatchObject({ day1: [1, 2], day2: [3, 1] });
    expect(getShown().totals?.slice(0, 2)).toEqual([
      [DAY_1, 2],
      [DAY_2, 2],
    ]);
    expect(queryClient.getQueryState(SEARCH_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(MONTH_KEY)?.isInvalidated).toBe(true);
  });

  it('이어서 지운 뒤 모두 실패하면 순서까지 그대로 되살린다', async () => {
    // Given
    const { session, httpClient, getShown } = createDeletion();
    httpClient.delete.mockRejectedValue(new NetworkError());
    session.hold({ kind: 'todo', todo: MULTI_DAY }, { holdMs: MINUTE_MS });
    session.hold({ kind: 'todo', todo: DAY_1_TODO }, { holdMs: MINUTE_MS });
    expect(getShown().day1).toEqual([]);

    // When
    await session.flush();

    // Then
    expect(getShown()).toMatchObject({ day1: [1, 2], day2: [3, 1] });
  });

  it('보내기 전에 앱이 꺼져도 다음에 다시 받도록 고친 목록과 달력을 낡은 값으로 둔다', () => {
    // Given
    const { session, queryClient } = createDeletion();
    const isStale = (queryKey: readonly unknown[]) =>
      queryClient
        .getQueryCache()
        .find({ queryKey })
        ?.isStaleByTime(5 * MINUTE_MS);
    expect(isStale(LIST_DAY_1)).toBe(false);

    // When
    session.hold({ kind: 'todo', todo: MULTI_DAY }, { holdMs: MINUTE_MS });

    // Then
    expect(isStale(LIST_DAY_1)).toBe(true);
    expect(isStale(MONTH_KEY)).toBe(true);
    session.dispose();
  });

  it('보낸 뒤 지운 할 일의 상세를 남기지 않는다', async () => {
    // Given
    const { session, httpClient, queryClient } = createDeletion();
    const detailKey = TODO_QUERY_KEYS.detail({ todoId: DAY_1_TODO.id });
    queryClient.setQueryData<unknown>(detailKey, { todo: DAY_1_TODO });
    httpClient.delete.mockResolvedValue(ok({ message: '할 일이 삭제되었습니다.' }));
    session.hold({ kind: 'todo', todo: DAY_1_TODO }, { holdMs: MINUTE_MS });

    // When
    await session.flush();

    // Then
    expect(queryClient.getQueryState(detailKey)).toBeUndefined();
  });

  describe('하위 할 일', () => {
    const DETAIL_KEY = TODO_QUERY_KEYS.detail({ todoId: MULTI_DAY.id });

    function createSubTodoDeletion() {
      const deletion = createDeletion();
      const { queryClient } = deletion;
      queryClient.setQueryData<unknown>(DETAIL_KEY, { todo: MULTI_DAY });
      const getItemIds = (todos: readonly Todo[] | undefined) =>
        todos?.find(({ id }) => id === MULTI_DAY.id)?.subTodos.map(({ id }) => id);

      return {
        ...deletion,
        getItems: () => ({
          day1: getItemIds(queryClient.getQueryData(LIST_DAY_1)?.todos),
          day2: getItemIds(queryClient.getQueryData(LIST_DAY_2)?.todos),
          detail: queryClient.getQueryData(DETAIL_KEY)?.todo.subTodos.map(({ id }) => id),
          search: getItemIds(
            queryClient.getQueryData(SEARCH_KEY)?.pages.flatMap(({ items }) => items),
          ),
        }),
      };
    }

    it('그 할 일이 보이는 모든 곳에서 바로 빠지고 할 일과 달력 숫자는 그대로다', () => {
      // Given
      const { session, getItems, getShown } = createSubTodoDeletion();
      const before = getShown();

      // When
      session.hold(
        { kind: 'sub-todo', todo: MULTI_DAY, subTodo: MIDDLE_ITEM },
        { holdMs: MINUTE_MS },
      );

      // Then
      const remaining = [11, 13];
      expect(getItems()).toEqual({
        day1: remaining,
        day2: remaining,
        detail: remaining,
        search: remaining,
      });
      expect(getShown()).toEqual(before);
      session.dispose();
    });

    it('되돌리거나 지우지 못하면 원래 자리에 돌아온다', async () => {
      // Given
      const { session, httpClient, getItems, undo } = createSubTodoDeletion();
      const target = { kind: 'sub-todo', todo: MULTI_DAY, subTodo: MIDDLE_ITEM } as const;
      const all = [11, 12, 13];
      session.hold(target, { holdMs: MINUTE_MS });

      // When
      undo();

      // Then
      expect(getItems()).toEqual({ day1: all, day2: all, detail: all, search: all });

      // When
      httpClient.delete.mockRejectedValue(new NetworkError());
      session.hold(target, { holdMs: MINUTE_MS });
      await session.flush();

      // Then
      expect(getItems()).toEqual({ day1: all, day2: all, detail: all, search: all });
    });
  });
});
