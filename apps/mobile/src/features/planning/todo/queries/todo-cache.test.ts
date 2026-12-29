import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import type { DateKey } from '@src/shared/date/date-key';
import { createPendingResponse, createTestQueryClient } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { type InfiniteData, QueryObserver, type QueryClient } from '@tanstack/react-query';
import { noop } from 'es-toolkit';

import {
  createFriendTodoListResult,
  createParentTodo,
  createSubTodo,
  createTodoListResult,
} from '../__tests__/sub-todo.fixtures';
import { createTodoDetails, createTodoSummary } from '../__tests__/todo.fixtures';
import {
  type DailyCompletionsResult,
  getCompletionMonthRange,
} from '../domains/daily-completions.model';
import type { TodoSearchPage } from '../domains/todo-search.model';
import type { Todo } from '../domains/todo.model';
import {
  beginCompletionWrite,
  beginTodoWrite,
  getCachedTodoDateSpan,
  getOptimisticListDate,
  getTodoSummaryRefetchInterval,
  invalidateCategorizedTodos,
  invalidateTodoDependentQueries,
  invalidateTodos,
  invalidateTodoSummaries,
  findCachedTodo,
  isTodoSummaryDateRequestable,
  removeTodoFromSearches,
  rollbackCompletionWrite,
  settleTodoBatchWrite,
  settleTodoEdit,
  settleTodoWrite,
  shouldPersistCompletionMonth,
  shouldPersistTodosByDate,
  syncDailyCompletionWithList,
  updateCachedTodo,
} from './todo-cache';
import { TODO_MUTATION_KEYS } from './todo-mutation-keys';
import { TODO_QUERY_KEYS } from './todo-query-keys';

const DAY = createDateKey('2026-07-14');
const NEXT_DAY = createDateKey('2026-07-15');
const MONTH = createDateKey('2026-07-01');
const NEXT_MONTH = createDateKey('2026-08-01');

const toCompletions = (month: DateKey): DailyCompletionsResult => ({
  completions: [],
  totalCompleteDays: 0,
  dateRange: getCompletionMonthRange(month),
});
const toSearch = (todos: Todo[]): InfiniteData<TodoSearchPage, number | undefined> => ({
  pages: [{ items: todos, nextCursor: null }],
  pageParams: [undefined],
});

function isInvalidated(client: QueryClient, queryKey: readonly unknown[]) {
  return client.getQueryState(queryKey)?.isInvalidated === true;
}

describe('todo-cache', () => {
  describe('getOptimisticListDate', () => {
    it('오늘이 기간 안인 여러 날 할 일은 오늘 목록을, 그 밖은 시작일 목록을 고친다', () => {
      // Given
      const multiDay = createParentTodo({
        startDate: createDateKey('2026-11-05'),
        endDate: createDateKey('2026-11-09'),
      });
      const pastOneDay = createParentTodo({
        startDate: createDateKey('2026-11-01'),
        endDate: null,
      });

      // When
      const dates = [
        getOptimisticListDate(multiDay, createDateKey('2026-11-07')),
        getOptimisticListDate(pastOneDay, createDateKey('2026-11-07')),
      ];

      // Then
      expect(dates).toEqual(['2026-11-07', '2026-11-01']);
    });
  });

  describe('검색 결과', () => {
    const workoutKey = TODO_QUERY_KEYS.search({ term: '운동', sort: 'LATEST' });
    const groceryKey = TODO_QUERY_KEYS.search({ term: '장보기', sort: 'LATEST' });
    const workout = createParentTodo({ id: 1, title: '운동', startDate: DAY });
    const grocery = createParentTodo({ id: 2, title: '장보기', startDate: DAY });

    function createSearchedClient() {
      const queryClient = createTestQueryClient();
      queryClient.setQueryData(workoutKey, toSearch([workout]));
      queryClient.setQueryData(groceryKey, toSearch([grocery]));
      return queryClient;
    }

    const getItems = (queryClient: QueryClient, queryKey: typeof workoutKey) =>
      queryClient.getQueryData(queryKey)?.pages.flatMap((page) => page.items);

    it('고친 할 일이 있는 결과만 쓰고 다른 결과의 낡음 표시는 지우지 않는다', async () => {
      // Given
      const queryClient = createSearchedClient();
      await queryClient.invalidateQueries({ queryKey: groceryKey });

      // When
      updateCachedTodo(queryClient, { date: DAY, todoId: 1 }, (todo) => ({
        ...todo,
        completed: true,
      }));

      // Then
      expect(getItems(queryClient, workoutKey)).toEqual([{ ...workout, completed: true }]);
      expect(getItems(queryClient, groceryKey)).toEqual([grocery]);
      expect(isInvalidated(queryClient, groceryKey)).toBe(true);
    });

    it('검색 결과에만 있는 할 일도 고치기 전 값으로 찾는다', () => {
      // Given
      const queryClient = createSearchedClient();

      // When
      const found = findCachedTodo(queryClient, { date: DAY, todoId: 1 });

      // Then
      expect(found).toEqual(workout);
    });

    it('제목을 고치면 응답을 바로 쓰고 모든 검색어를 다시 받게 한다', async () => {
      // Given
      const queryClient = createSearchedClient();
      const after = { ...workout, title: '장보기 전에 운동' };

      // When
      await settleTodoEdit(queryClient, { before: workout, after });

      // Then
      expect(getItems(queryClient, workoutKey)).toEqual([after]);
      expect(isInvalidated(queryClient, workoutKey)).toBe(true);
      expect(isInvalidated(queryClient, groceryKey)).toBe(true);
    });

    it('지운 할 일을 결과에서 뺀다', () => {
      // Given
      const queryClient = createSearchedClient();

      // When
      removeTodoFromSearches(queryClient, { todoId: 1 });

      // Then
      expect(getItems(queryClient, workoutKey)).toEqual([]);
      expect(getItems(queryClient, groceryKey)).toEqual([grocery]);
    });

    it.each([
      ['완료 체크', { todoId: 1 }, false],
      ['만들기', {}, true],
    ])('다른 쓰기와 겹치지 않은 %s의 검색 결과 낡음 표시', async (_name, target, expected) => {
      // Given
      const queryClient = createSearchedClient();
      const write = { date: DAY, ...target, isCompletionAffected: true };

      // When
      await queryClient
        .getMutationCache()
        .build(queryClient, {
          mutationKey: TODO_MUTATION_KEYS.listWrites(),
          mutationFn: async () => {
            const ticket = await beginTodoWrite(queryClient, write);
            await settleTodoWrite(queryClient, {
              ...write,
              span: { startDate: DAY, endDate: DAY },
              hasFailed: false,
              ticket,
            });
          },
        })
        .execute(undefined);

      // Then
      expect(isInvalidated(queryClient, workoutKey)).toBe(expected);
    });
  });

  describe('완료 변경 되돌리기', () => {
    const listKey = TODO_QUERY_KEYS.listByDate({ date: DAY });
    const detailKey = TODO_QUERY_KEYS.detail({ todoId: 1 });
    const searchKey = TODO_QUERY_KEYS.search({ term: '운동', sort: 'LATEST' });
    const otherSearchKey = TODO_QUERY_KEYS.search({ term: '아침', sort: 'LATEST' });

    it('실패하면 조회마다 원래 완료로 돌아가고 나중에 고친 제목은 남는다', async () => {
      // Given
      const client = createTestQueryClient();
      const todo = createParentTodo({ startDate: DAY, title: '아침 운동', completed: true });
      const unchecked = { ...todo, completed: false };
      client.setQueryData(listKey, createTodoListResult({ todos: [todo] }));
      client.setQueryData(detailKey, createTodoDetails({ todo: unchecked }));
      client.setQueryData(searchKey, toSearch([todo]));
      client.setQueryData(otherSearchKey, toSearch([unchecked]));
      const change = { todoId: todo.id, date: DAY, completed: false };

      // When
      const before = await beginCompletionWrite(client, change);

      // Then
      expect(client.getQueryData(listKey)?.todos).toEqual([unchecked]);
      expect(client.getQueryData(detailKey)?.todo).toEqual(unchecked);
      expect(client.getQueryData(searchKey)).toEqual(toSearch([unchecked]));

      // When
      const renamed = { ...unchecked, title: '산책' };
      client.setQueryData(listKey, createTodoListResult({ todos: [renamed] }));
      rollbackCompletionWrite(client, change, before);

      // Then
      expect(client.getQueryData(listKey)?.todos).toEqual([{ ...todo, title: '산책' }]);
      expect(client.getQueryData(detailKey)?.todo).toEqual(unchecked);
      expect(client.getQueryData(searchKey)).toEqual(toSearch([todo]));
      expect(client.getQueryData(otherSearchKey)).toEqual(toSearch([unchecked]));
    });

    it('목록에 없는 항목도 풀고 실패하면 그 사이 생기거나 사라진 항목은 그대로 둔다', async () => {
      // Given
      const client = createTestQueryClient();
      const parent = createParentTodo({ startDate: DAY, completed: true });
      const item = createSubTodo({ id: 5, completed: true });
      const todo = { ...parent, subTodos: [item] };
      const unchecked = { ...item, completed: false };
      const change = { todoId: parent.id, subTodoId: item.id, date: DAY, completed: false };
      client.setQueryData(listKey, createTodoListResult({ todos: [parent] }));
      client.setQueryData(detailKey, createTodoDetails({ todo }));
      client.setQueryData(searchKey, toSearch([todo]));

      // When
      const before = await beginCompletionWrite(client, change);

      // Then
      expect(client.getQueryData(detailKey)?.todo).toEqual({ ...parent, subTodos: [unchecked] });
      expect(client.getQueryData(searchKey)?.pages[0]?.items[0]?.subTodos).toEqual([unchecked]);

      // When
      const sibling = createSubTodo({ id: 6 });
      const refreshed = { ...parent, subTodos: [unchecked] };
      client.setQueryData(listKey, createTodoListResult({ todos: [refreshed] }));
      client.setQueryData(otherSearchKey, toSearch([refreshed]));
      client.setQueryData(searchKey, toSearch([parent]));
      client.setQueryData(
        detailKey,
        createTodoDetails({
          todo: { ...parent, subTodos: [sibling, { ...unchecked, title: '바꾼 이름' }] },
        }),
      );
      rollbackCompletionWrite(client, change, before);

      // Then
      expect(client.getQueryData(listKey)?.todos).toEqual([refreshed]);
      expect(client.getQueryData(detailKey)?.todo.subTodos).toEqual([
        sibling,
        { ...item, title: '바꾼 이름' },
      ]);
      expect(client.getQueryData(searchKey)).toEqual(toSearch([parent]));
      expect(client.getQueryData(otherSearchKey)).toEqual(toSearch([refreshed]));
    });

    it('같은 할 일이 검색 두 쪽에 걸치면 각 쪽의 완료와 커서를 지킨다', async () => {
      // Given
      const client = createTestQueryClient();
      const todo = createParentTodo({ startDate: DAY, completed: false });
      const other = createParentTodo({ id: 2, startDate: DAY });
      const original = {
        pages: [
          { items: [todo, other], nextCursor: other.id },
          { items: [{ ...todo, completed: true }], nextCursor: null },
        ],
        pageParams: [undefined, other.id],
      };
      client.setQueryData(searchKey, original);
      await client.invalidateQueries({ queryKey: searchKey });
      const change = { todoId: todo.id, date: DAY, completed: false };

      // When
      const before = await beginCompletionWrite(client, change);

      // Then
      expect(client.getQueryData(searchKey)?.pages[1]?.items).toEqual([todo]);
      expect(isInvalidated(client, searchKey)).toBe(true);
      expect(client.getQueryData(listKey)).toBeUndefined();
      expect(client.getQueryData(detailKey)).toBeUndefined();

      // When
      rollbackCompletionWrite(client, change, before);

      // Then
      expect(client.getQueryData(searchKey)).toEqual(original);
      expect(isInvalidated(client, searchKey)).toBe(true);
    });
  });

  describe('캐시에서 할 일 찾기', () => {
    it('알림으로 연 상세처럼 그날 목록이 없으면 상세의 여러 날 기간으로 달력 범위를 고른다', () => {
      // Given
      const queryClient = createTestQueryClient();
      const multiDay = createParentTodo({
        id: 7,
        startDate: DAY,
        endDate: createDateKey('2026-07-22'),
      });
      queryClient.setQueryData(TODO_QUERY_KEYS.detail({ todoId: 7 }), {
        todo: multiDay,
        owner: { id: 'u', name: null, profileImage: null },
        permissions: { canEdit: true, canComment: true, canThank: false },
        nudgeAvailability: null,
        metrics: { viewCount: 0, commentCount: 0 },
      });

      // When
      const span = getCachedTodoDateSpan(queryClient, { date: NEXT_DAY, todoId: 7 });

      // Then
      expect(span).toEqual({ startDate: DAY, endDate: '2026-07-22' });
    });

    it('어디에도 없으면 보고 있는 하루로 본다', () => {
      // Given
      const queryClient = createTestQueryClient();

      // When
      const span = getCachedTodoDateSpan(queryClient, { date: NEXT_DAY, todoId: 7 });

      // Then
      expect(span).toEqual({ startDate: NEXT_DAY, endDate: NEXT_DAY });
    });
  });

  describe('할 일 쓰기 정리', () => {
    function createSeededClient() {
      const client = createTestQueryClient();
      client.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DAY }), createTodoListResult());
      client.setQueryData(TODO_QUERY_KEYS.listByDate({ date: NEXT_DAY }), createTodoListResult());
      client.setQueryData(
        TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }),
        toCompletions(MONTH),
      );
      client.setQueryData(
        TODO_QUERY_KEYS.completionsByMonth({ month: NEXT_MONTH }),
        toCompletions(NEXT_MONTH),
      );
      client.setQueryData(
        TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: null }),
        createTodoSummary({ date: DAY }),
      );
      client.setQueryData(
        TODO_QUERY_KEYS.widgetSummaryByDate({ date: NEXT_DAY, userId: null }),
        createTodoSummary({ date: NEXT_DAY }),
      );
      return client;
    }

    // 화면 없이 쓰기를 돌리려고 TanStack 내부 MutationCache.build().execute()를 쓰고, 쓰기는 onSettled가 끝나야
    // success가 된다는 순서에 기댄다. TanStack을 올려 이 테스트가 깨지면 이 두 가정부터 본다
    /** 쓰기 콜백 안에서 부르는 정리라 그 쓰기 자신을 진행 중으로 센다. 돌려준 함수가 쓰기를 끝낸다 */
    function startWrite(client: QueryClient) {
      const response = createPendingResponse(undefined);
      const running = client
        .getMutationCache()
        .build(client, {
          mutationKey: TODO_MUTATION_KEYS.listWrites(),
          mutationFn: () => response.response,
        })
        .execute(undefined);
      return () => {
        response.settle();
        return running;
      };
    }

    it('저장 전에 시작한 위젯 조회가 늦게 끝나도 저장 뒤의 숫자를 유지한다', async () => {
      // Given
      const client = createSeededClient();
      const key = TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: null });
      const stale = createPendingResponse(
        createTodoSummary({ date: DAY, totalTodos: 1, completedTodos: 0 }),
      );
      const fresh = createTodoSummary({
        date: DAY,
        totalTodos: 1,
        completedTodos: 1,
        completionRate: 100,
        isComplete: true,
      });
      const fetchSummary = jest.fn(async () => fresh).mockReturnValueOnce(stale.response);
      const unsubscribe = new QueryObserver(client, {
        queryKey: key,
        queryFn: fetchSummary,
        staleTime: Infinity,
      }).subscribe(noop);
      const reading = client.refetchQueries({ queryKey: key });
      const finish = startWrite(client);

      // When
      await settleTodoWrite(client, {
        date: DAY,
        todoId: 1,
        span: { startDate: DAY, endDate: DAY },
        isCompletionAffected: true,
        hasFailed: false,
        ticket: {
          sequence: Number.MAX_SAFE_INTEGER,
          startedWithOthers: false,
          interruptedKeys: [],
        },
      });
      await finish();
      stale.settle();
      await reading;
      await client.getQueryCache().find({ queryKey: key })?.promise;

      // Then
      expect(fetchSummary).toHaveBeenCalledTimes(2);
      expect(client.getQueryData(key)).toEqual(fresh);
      unsubscribe();
    });

    it('하루짜리를 다 불러온 목록에서 고쳤으면 그 목록·달력은 그대로 두고 그날 위젯 요약만 낡음으로 표시한다', async () => {
      // Given
      const client = createSeededClient();
      const finishWrite = startWrite(client);

      // When
      await settleTodoWrite(client, {
        date: DAY,
        todoId: 1,
        span: { startDate: DAY, endDate: DAY },
        isCompletionAffected: true,
        hasFailed: false,
        ticket: {
          sequence: Number.MAX_SAFE_INTEGER,
          startedWithOthers: false,
          interruptedKeys: [],
        },
      });

      // Then
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: DAY }))).toBe(false);
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: NEXT_DAY }))).toBe(false);
      expect(isInvalidated(client, TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }))).toBe(
        false,
      );
      expect(
        isInvalidated(client, TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: null })),
      ).toBe(true);
      expect(
        isInvalidated(
          client,
          TODO_QUERY_KEYS.widgetSummaryByDate({ date: NEXT_DAY, userId: null }),
        ),
      ).toBe(false);
      await finishWrite();
    });

    it('여러 날 할 일은 기간 안의 다른 날짜 목록과 겹치는 달력 범위만 낡음으로 표시한다', async () => {
      // Given
      const client = createSeededClient();
      const finishWrite = startWrite(client);

      // When
      await settleTodoWrite(client, {
        date: DAY,
        span: { startDate: DAY, endDate: NEXT_DAY },
        isCompletionAffected: true,
        hasFailed: false,
        ticket: {
          sequence: Number.MAX_SAFE_INTEGER,
          startedWithOthers: false,
          interruptedKeys: [],
        },
      });

      // Then
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: DAY }))).toBe(false);
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: NEXT_DAY }))).toBe(true);
      expect(isInvalidated(client, TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }))).toBe(
        true,
      );
      expect(isInvalidated(client, TODO_QUERY_KEYS.completionsByMonth({ month: NEXT_MONTH }))).toBe(
        false,
      );
      await finishWrite();
    });

    it('실패하면 고친 목록·상세·그날 달력까지 서버 값으로 다시 맞춘다', async () => {
      // Given
      const client = createSeededClient();
      const detailKey = TODO_QUERY_KEYS.detail({ todoId: 1 });
      client.getQueryCache().build(client, { queryKey: detailKey });
      const finishWrite = startWrite(client);

      // When
      await settleTodoWrite(client, {
        date: DAY,
        todoId: 1,
        span: { startDate: DAY, endDate: DAY },
        isCompletionAffected: true,
        hasFailed: true,
        ticket: {
          sequence: Number.MAX_SAFE_INTEGER,
          startedWithOthers: false,
          interruptedKeys: [],
        },
      });

      // Then
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: DAY }))).toBe(true);
      expect(isInvalidated(client, detailKey)).toBe(true);
      expect(isInvalidated(client, TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }))).toBe(
        true,
      );
      await finishWrite();
    });

    it('낡음 표시를 기다리는 사이 이 쓰기가 끝나도 다른 쓰기가 남아 있으면 다시 받지 않는다', async () => {
      // Given
      const client = createSeededClient();
      const fetchList = jest.fn(async () => createTodoListResult());
      const unsubscribe = new QueryObserver(client, {
        queryKey: TODO_QUERY_KEYS.listByDate({ date: DAY }),
        queryFn: fetchList,
        staleTime: Infinity,
      }).subscribe(noop);
      const finishOtherWrite = startWrite(client);
      const response = createPendingResponse(undefined);
      const settled = Promise.withResolvers<void>();
      // 실제 쓰기처럼 onSettled가 정리를 기다리지 않아, 정리가 낡음 표시를 기다리는 사이 이 쓰기가 끝난다
      const running = client
        .getMutationCache()
        .build(client, {
          mutationKey: TODO_MUTATION_KEYS.listWrites(),
          mutationFn: () => response.response,
          onSettled: () => {
            settleTodoWrite(client, {
              date: DAY,
              todoId: 1,
              span: { startDate: DAY, endDate: DAY },
              isCompletionAffected: false,
              hasFailed: true,
              ticket: {
                sequence: Number.MAX_SAFE_INTEGER,
                startedWithOthers: false,
                interruptedKeys: [],
              },
            }).then(settled.resolve, settled.reject);
          },
        })
        .execute(undefined);

      // When
      response.settle();
      await running;
      await settled.promise;

      // Then
      expect(client.isMutating({ mutationKey: TODO_MUTATION_KEYS.listWrites() })).toBe(1);
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: DAY }))).toBe(true);
      expect(fetchList).not.toHaveBeenCalled();
      await finishOtherWrite();
      unsubscribe();
    });
  });

  describe('쓰기 묶음 밖의 여러 할 일 쓰기', () => {
    function startWrite(client: QueryClient) {
      const response = createPendingResponse(undefined);
      const running = client
        .getMutationCache()
        .build(client, {
          mutationKey: TODO_MUTATION_KEYS.listWrites(),
          mutationFn: () => response.response,
        })
        .execute(undefined);
      return () => {
        response.settle();
        return running;
      };
    }

    function observeList(client: QueryClient) {
      const fetchList = jest.fn(async () => createTodoListResult());
      client.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DAY }), createTodoListResult());
      const unsubscribe = new QueryObserver(client, {
        queryKey: TODO_QUERY_KEYS.listByDate({ date: DAY }),
        queryFn: fetchList,
        staleTime: Infinity,
      }).subscribe(noop);
      return { fetchList, unsubscribe };
    }

    it('진행 중인 체크가 있으면 낡음만 표시해 그 낙관적 값을 덮지 않는다', async () => {
      // Given
      const client = createTestQueryClient();
      const { fetchList, unsubscribe } = observeList(client);
      const finishWrite = startWrite(client);

      // When
      await settleTodoBatchWrite(client);

      // Then
      expect(isInvalidated(client, TODO_QUERY_KEYS.listByDate({ date: DAY }))).toBe(true);
      expect(fetchList).not.toHaveBeenCalled();
      await finishWrite();
      unsubscribe();
    });

    it('진행 중인 체크가 없으면 보이는 목록을 바로 다시 받는다', async () => {
      // Given
      const client = createTestQueryClient();
      const { fetchList, unsubscribe } = observeList(client);

      // When
      await settleTodoBatchWrite(client);

      // Then
      expect(fetchList).toHaveBeenCalledTimes(1);
      unsubscribe();
    });
  });

  describe('바뀐 날짜를 모를 때의 무효화', () => {
    const listKey = TODO_QUERY_KEYS.listByDate({ date: DAY });
    const completionKey = TODO_QUERY_KEYS.completionsByMonth({ month: MONTH });
    const friendKey = TODO_QUERY_KEYS.friendListByDate({ userId: 'u', date: DAY });
    const categoryKey = TODO_CATEGORY_QUERY_KEYS.list();

    function createSeededClient() {
      const client = createTestQueryClient();
      client.setQueryData(listKey, createTodoListResult({ todos: [createParentTodo({ id: 7 })] }));
      client.setQueryData(completionKey, toCompletions(MONTH));
      client.setQueryData(friendKey, createFriendTodoListResult());
      client.setQueryData(categoryKey, { categories: [] });

      return client;
    }

    it('내 할 일과 카테고리를 무효화하고 친구 목록은 건드리지 않는다', async () => {
      // Given
      const client = createSeededClient();

      // When
      await invalidateTodos(client);

      // Then
      expect(isInvalidated(client, listKey)).toBe(true);
      expect(isInvalidated(client, completionKey)).toBe(true);
      expect(isInvalidated(client, categoryKey)).toBe(true);
      expect(isInvalidated(client, friendKey)).toBe(false);
    });

    it('댓글 수가 바뀌면 그 할 일을 보여 주는 목록만 무효화한다', async () => {
      // Given
      const client = createSeededClient();
      const otherListKey = TODO_QUERY_KEYS.listByDate({ date: NEXT_DAY });
      client.setQueryData(
        otherListKey,
        createTodoListResult({ todos: [createParentTodo({ id: 8 })] }),
      );

      // When
      await invalidateTodoSummaries(client, { todoId: 7 });

      // Then
      expect(isInvalidated(client, listKey)).toBe(true);
      expect(isInvalidated(client, otherListKey)).toBe(false);
      expect(isInvalidated(client, friendKey)).toBe(false);
    });

    it('할 일이 바뀌면 refreshOnTodoChange로 밝힌 다른 피처의 조회만 무효화한다', async () => {
      // Given
      const client = createSeededClient();
      const dependentKey = ['other-feature', 'depends-on-todo'];
      const independentKey = ['other-feature', 'independent'];
      client.setQueryData(dependentKey, 1);
      client.setQueryData(independentKey, 1);
      client
        .getQueryCache()
        .find({ queryKey: dependentKey })
        ?.setOptions({
          meta: { refreshOnTodoChange: true },
        });

      // When
      await invalidateTodoDependentQueries(client);

      // Then
      expect(isInvalidated(client, dependentKey)).toBe(true);
      expect(isInvalidated(client, independentKey)).toBe(false);
      expect(isInvalidated(client, listKey)).toBe(false);
    });

    it('카테고리 이름·색이 바뀌면 목록·완료 통계·상세만 무효화한다', async () => {
      // Given
      const client = createSeededClient();
      const detailKey = TODO_QUERY_KEYS.detail({ todoId: 7 });
      client.getQueryCache().build(client, { queryKey: detailKey });

      // When
      await invalidateCategorizedTodos(client);

      // Then
      expect(isInvalidated(client, listKey)).toBe(true);
      expect(isInvalidated(client, completionKey)).toBe(true);
      expect(isInvalidated(client, detailKey)).toBe(true);
      expect(isInvalidated(client, friendKey)).toBe(false);
      expect(isInvalidated(client, categoryKey)).toBe(false);
    });
  });

  describe('달력 요약 맞추기', () => {
    it('그날을 담은 범위만 고치고 같은 접두사의 위젯 요약·개요 캐시는 건드리지 않는다', () => {
      // Given
      const client = createTestQueryClient();
      const widgetKey = TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: 'u' });
      const widgetSummary = createTodoSummary({ date: DAY });
      const overview = { hasTodo: true, hasCompletedTodo: false, hasActiveRepeat: false };
      const nextMonth = toCompletions(NEXT_MONTH);
      client.setQueryData(widgetKey, widgetSummary);
      client.setQueryData(TODO_QUERY_KEYS.overview(), overview);
      client.setQueryData(TODO_QUERY_KEYS.listByDate({ date: DAY }), createTodoListResult());
      client.setQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: NEXT_MONTH }), nextMonth);
      client.setQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }), {
        ...toCompletions(MONTH),
        completions: [
          {
            date: DAY,
            totalTodos: 1,
            completedTodos: 0,
            isComplete: false,
            completionRate: 0,
            categoryBreakdown: [],
          },
        ],
      });

      // When
      syncDailyCompletionWithList(client, { date: DAY });

      // Then
      expect(client.getQueryData(widgetKey)).toBe(widgetSummary);
      expect(client.getQueryData(TODO_QUERY_KEYS.overview())).toBe(overview);
      expect(client.getQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: NEXT_MONTH }))).toBe(
        nextMonth,
      );
      expect(
        client.getQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }))?.completions,
      ).toEqual([]);
    });
  });

  describe('shouldPersistTodosByDate', () => {
    const todayKey = createDateKey('2026-11-03');

    it.each(['2026-11-02', '2026-11-03', '2026-11-04'])('%s 목록은 기기에 남긴다', (date) => {
      // When
      const result = shouldPersistTodosByDate({ date: createDateKey(date), todayKey: todayKey });

      // Then
      expect(result).toBe(true);
    });

    it.each(['2026-11-01', '2026-11-05', '2026-10-03'])('%s 목록은 남기지 않는다', (date) => {
      // When
      const result = shouldPersistTodosByDate({ date: createDateKey(date), todayKey: todayKey });

      // Then
      expect(result).toBe(false);
    });

    it('달이 바뀌는 날에도 앞뒤 하루를 남긴다', () => {
      // When
      const monthEnd = shouldPersistTodosByDate({
        date: createDateKey('2026-10-31'),
        todayKey: createDateKey('2026-11-01'),
      });
      const yearEnd = shouldPersistTodosByDate({
        date: createDateKey('2027-01-01'),
        todayKey: createDateKey('2026-12-31'),
      });

      // Then
      expect(monthEnd).toBe(true);
      expect(yearEnd).toBe(true);
    });
  });

  describe('shouldPersistCompletionMonth', () => {
    it.each([
      { name: '지지난달', month: '2026-11-01', expected: false },
      { name: '지난달', month: '2026-12-01', expected: true },
      { name: '이번 달', month: '2027-01-01', expected: true },
      { name: '다음 달', month: '2027-02-01', expected: true },
      { name: '다다음 달', month: '2027-03-01', expected: false },
    ])('해가 바뀐 1월에 $name의 기록을 기기에 남기는지는 $expected다', ({ month, expected }) => {
      // When
      const result = shouldPersistCompletionMonth({
        month: createDateKey(month),
        todayKey: createDateKey('2027-01-31'),
      });

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isTodoSummaryDateRequestable', () => {
    const todayKey = createDateKey('2026-12-31');

    it.each([
      ['2026-12-30', false],
      ['2026-12-31', true],
      ['2027-01-01', true],
      ['2027-01-21', false],
    ])('%s 요약은 서버에 물을 수 있는지 %s다', (date, expected) => {
      // When
      const result = isTodoSummaryDateRequestable({ date: createDateKey(date), todayKey });

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('getTodoSummaryRefetchInterval', () => {
    const success = (responseDate: string, dataUpdateCount = 1) =>
      ({
        data: { date: createDateKey(responseDate) },
        status: 'success',
        dataUpdateCount,
        errorUpdateCount: 0,
      }) as const;

    it('오늘 요청에 전날 요약이 오면 서버가 날짜를 따라잡을 때까지 짧게 다시 묻는다', () => {
      // Given
      const state = success('2026-07-12');

      // When
      const interval = getTodoSummaryRefetchInterval(state, createDateKey('2026-07-13'));

      // Then
      expect(interval).toBe(5000);
    });

    it('요청한 날짜의 요약이 오면 다시 묻지 않는다', () => {
      // Given
      const state = success('2026-07-13');

      // When
      const interval = getTodoSummaryRefetchInterval(state, createDateKey('2026-07-13'));

      // Then
      expect(interval).toBe(false);
    });

    it('따라잡지 못한 채 네 번 물었으면 더 묻지 않는다', () => {
      // Given
      const state = success('2026-07-12', 5);

      // When
      const interval = getTodoSummaryRefetchInterval(state, createDateKey('2026-07-13'));

      // Then
      expect(interval).toBe(false);
    });
  });
});
