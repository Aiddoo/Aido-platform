import { todoCategorySummarySchema } from '@aido/api/contracts/todo-category/v1';
import type { FriendTodoListItem, TodoItemResponse } from '@aido/api/contracts/todo/v1';
import { useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import {
  createTodoCategoryListDto,
  createTodoCategorySummaryDto,
} from '@src/features/planning/category/__tests__/todo-category.fixtures';
import '@src/shared/i18n/init';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createTestQueryClient,
  deliverQueryNotifications,
  createTestDi,
  getTrackedEvents,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import {
  hashKey,
  type QueryKey,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import { noop, uniq, uniqBy } from 'es-toolkit';
import { Profiler } from 'react';

import {
  createDailyCompletionsDto,
  createTodoApiError,
  createTodoDto,
  createTodoFormValues,
  PLAIN_TODO_CREATION,
  createTodoItemResponseDto,
  createTodoListResponseDto,
} from '../__tests__/todo.fixtures';
import { getCompletionMonthRange } from '../domains/daily-completions.model';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { TodoDeletionTarget } from '../domains/todo-deletion.model';
import type { TodoEditScope, TodoRepeat } from '../domains/todo-repeat.model';
import { TodoPolicy } from '../domains/todo.model';
import type { TodoResponse } from '../schemas/todo-response.schema';
import {
  useAddSubTodoMutationOptions,
  useReorderSubTodosMutationOptions,
  useToggleSubTodoMutationOptions,
  useUpdateSubTodoMutationOptions,
} from './sub-todo.mutations';
import { findCachedTodo } from './todo-cache';
import { TODO_QUERY_KEYS } from './todo-query-keys';
import {
  useCreateRecurringTodoMutationOptions,
  useStopTodoSeriesMutationOptions,
} from './todo-series.mutations';
import {
  useChangeTodoCategoryMutationOptions,
  useCreateTodoMutationOptions,
  useReorderTodoMutationOptions,
  useToggleTodoMutationOptions,
  useUpdateTodoMutationOptions,
  useUpdateTodoScheduleMutationOptions,
} from './todo.mutations';
import {
  useGetDailyCompletionsInRangeQueriesOptions,
  useGetDailyCompletionsQueryOptions,
  useGetFriendTodosQueryOptions,
  useGetTodoDetailsQueryOptions,
  useGetTodoOverviewQueryOptions,
  useGetTodosByDateQueryOptions,
  useGetTodoSummaryQueryOptions,
} from './todo.queries';

const DAY = createDateKey('2026-03-08');
const OTHER_DAY = createDateKey('2026-03-20');
const MOVED_DAY = createDateKey('2026-04-20');
const MONTH = createDateKey('2026-03-01');
const NEXT_MONTH = createDateKey('2026-04-01');
const FRIEND_ID = 'friend-1';
const OWNER_ID = 'clz7x5p8k0010qz0z8z8z8z8z';
const WEEKLY: TodoRepeat = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: ['SUN'],
  end: { type: 'NEVER' },
};

/** 보는 화면이 붙들고 있는 조회. 이름으로 다시 받은 조회를 읽는다 */
const WATCHED: Record<string, QueryKey> = {
  'list:day': TODO_QUERY_KEYS.listByDate({ date: DAY }),
  'list:other-day': TODO_QUERY_KEYS.listByDate({ date: OTHER_DAY }),
  'calendar:month': TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }),
  'calendar:next-month': TODO_QUERY_KEYS.completionsByMonth({ month: NEXT_MONTH }),
  'widget:day': TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: OWNER_ID }),
  overview: TODO_QUERY_KEYS.overview(),
  categories: TODO_CATEGORY_QUERY_KEYS.list(),
  'friend:day': TODO_QUERY_KEYS.friendListByDate({ userId: FRIEND_ID, date: DAY }),
  'detail:1': TODO_QUERY_KEYS.detail({ todoId: 1 }),
};

function item(id: number, completed = false): TodoItemResponse {
  return createTodoItemResponseDto({ id, title: `항목 ${id}`, completed, sortOrder: id });
}

/** 서버처럼 요청을 받은 순간 고치고, 조회에는 그 상태를 돌려준다. 쓰기 응답이 오는 때는 테스트가 정한다 */
function createTodoServer() {
  const state = {
    todos: [
      createTodoDto({ id: 1, startDate: DAY, items: [item(11), item(12, true)] }),
      createTodoDto({ id: 2, startDate: DAY, sortOrder: 1 }),
      createTodoDto({ id: 3, startDate: DAY, sortOrder: 2, completed: true }),
      createTodoDto({ id: 4, startDate: OTHER_DAY }),
    ],
    nextId: 501,
  };
  const withStats = (todo: TodoResponse): TodoResponse => ({
    ...todo,
    itemStats: {
      total: todo.items.length,
      completed: todo.items.filter((each) => each.completed).length,
    },
  });
  const find = (todoId: number) => state.todos.find((todo) => todo.id === todoId);
  const replace = (todoId: number, update: (todo: TodoResponse) => TodoResponse) => {
    state.todos = state.todos.map((todo) => (todo.id === todoId ? withStats(update(todo)) : todo));
    return { message: 'ok', todo: find(todoId) };
  };
  const isOn = (todo: TodoResponse, date: string) =>
    todo.startDate <= date && date <= (todo.endDate ?? todo.startDate);

  function get(url: string, params: Record<string, unknown> = {}): unknown {
    if (url === 'v1/todo-categories') {
      return createTodoCategoryListDto();
    }
    if (url === 'v1/todos/overview') {
      return {
        hasTodo: state.todos.length > 0,
        hasCompletedTodo: state.todos.some((todo) => todo.completed),
        hasActiveRepeat: state.todos.some((todo) => todo.recurrenceGroupId != null),
      };
    }
    if (url === 'v1/todos/summary') {
      const dayTodos = state.todos.filter((todo) => isOn(todo, String(params.date)));
      const completedTodos = dayTodos.filter((todo) => todo.completed).length;
      return {
        date: params.date,
        totalTodos: dayTodos.length,
        completedTodos,
        completionRate: 0,
        isComplete: false,
        currentStreak: 0,
        topTodos: [],
      };
    }
    if (url === 'v1/daily-completions') {
      const startDate = String(params.startDate);
      const endDate = String(params.endDate);
      const dates = uniq(state.todos.map((todo) => todo.startDate)).filter(
        (date) => startDate <= date && date <= endDate,
      );
      const completions = dates.sort().map((date) => {
        const dayTodos = state.todos.filter((todo) => todo.startDate === date);
        const completedTodos = dayTodos.filter((todo) => todo.completed).length;
        return {
          date,
          totalTodos: dayTodos.length,
          completedTodos,
          isComplete: completedTodos === dayTodos.length,
          completionRate: Math.round((completedTodos / dayTodos.length) * 100),
          categoryColors: uniq(dayTodos.map((todo) => todo.category.color)).sort(),
          categoryBreakdown: uniqBy(dayTodos, (todo) => todo.category.id).map(({ category }) => {
            const categoryTodos = dayTodos.filter((todo) => todo.category.id === category.id);
            return {
              categoryId: category.id,
              color: category.color,
              totalTodos: categoryTodos.length,
              completedTodos: categoryTodos.filter((todo) => todo.completed).length,
            };
          }),
        };
      });
      return {
        completions,
        totalCompleteDays: completions.filter((completion) => completion.isComplete).length,
        dateRange: { startDate, endDate },
      };
    }
    if (url.startsWith('v1/todos/friends/')) {
      const items: FriendTodoListItem[] = [];
      return { items, pagination: { hasNext: false, nextCursor: null, size: 50 } };
    }
    const details = /^v1\/todos\/(\d+)\/details$/.exec(url);
    if (details != null) {
      return {
        todo: find(Number(details[1])),
        owner: { id: OWNER_ID, name: '나', profileImage: null },
        permissions: { canEdit: true, canComment: true, canNudge: false, canThank: false },
        metrics: { viewCount: 0, commentCount: 0 },
      };
    }
    const todos = state.todos.filter(
      (todo) =>
        (params.startDate == null || isOn(todo, String(params.startDate))) &&
        (params.completed == null || todo.completed === params.completed),
    );
    const size = typeof params.size === 'number' ? params.size : todos.length;
    return {
      items: todos.slice(0, size),
      pagination: { hasNext: false, nextCursor: null, size },
    };
  }

  function write(method: 'post' | 'patch' | 'delete', url: string, body: unknown): unknown {
    const input = typeof body === 'object' && body != null ? body : {};
    const path = url.replace(/^v1\/todos\/?/, '').split('/');
    const todoId = Number(path[0]);
    if (method === 'post' && url === 'v1/todos') {
      const title = 'title' in input ? String(input.title) : '';
      const created = createTodoDto({ id: state.nextId, title, startDate: DAY, sortOrder: 9 });
      state.nextId += 1;
      state.todos = [...state.todos, created];
      if (!('repeat' in input) || input.repeat == null) {
        return { message: 'ok', todo: created };
      }
      const series = {
        id: 'series-1',
        title,
        categoryId: created.category.id,
        visibility: created.visibility,
        scheduledTime: null,
        timezone: 'Asia/Seoul',
        repeat: input.repeat,
        startDate: DAY,
        nextOccurrenceDate: DAY,
        isActive: true,
        checklist: [],
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
      return { message: 'ok', todo: created, series };
    }
    if (path[1] === 'complete') {
      return replace(todoId, (todo) => ({
        ...todo,
        completed: 'completed' in input && input.completed === true,
      }));
    }
    if (path[1] === 'items' && method === 'post') {
      const title = 'title' in input ? String(input.title) : '';
      // 끝낸 일에 항목을 더하면 서버가 완료를 푼다
      return replace(todoId, (todo) => ({
        ...todo,
        completed: false,
        items: [...todo.items, { ...item(state.nextId++), title }],
      }));
    }
    if (path[1] === 'items' && path[2] === 'reorder') {
      const itemIds = 'itemIds' in input && Array.isArray(input.itemIds) ? input.itemIds : [];
      return replace(todoId, (todo) => ({
        ...todo,
        items: itemIds.flatMap((id) => todo.items.filter((each) => each.id === id)),
      }));
    }
    if (path[1] === 'items') {
      const itemId = Number(path[2]);
      if (method === 'delete') {
        return replace(todoId, (todo) => ({
          ...todo,
          items: todo.items.filter((each) => each.id !== itemId),
        }));
      }
      return replace(todoId, (todo) => ({
        ...todo,
        items: todo.items.map((each) => (each.id === itemId ? { ...each, ...input } : each)),
      }));
    }
    if (method === 'delete') {
      state.todos = state.todos.filter((todo) => todo.id !== todoId);
      return { message: 'ok' };
    }
    if (path[1] === 'reorder') {
      return replace(todoId, (todo) => todo);
    }
    if (path[1] === 'category') {
      const categoryId = 'categoryId' in input ? Number(input.categoryId) : 0;
      const category =
        createTodoCategoryListDto().items.find((each) => each.id === categoryId) ?? null;
      return replace(todoId, (todo) =>
        category == null
          ? todo
          : {
              ...todo,
              category: todoCategorySummarySchema.parse(category),
            },
      );
    }
    return replace(todoId, (todo) => ({
      ...todo,
      ...('title' in input && typeof input.title === 'string' && { title: input.title }),
      ...('startDate' in input &&
        typeof input.startDate === 'string' && { startDate: input.startDate }),
    }));
  }

  return { state, get, write, find };
}

function WatchedQueries() {
  useQuery(useGetTodosByDateQueryOptions({ date: OTHER_DAY }));
  useQuery(useGetDailyCompletionsQueryOptions({ month: NEXT_MONTH }));
  // 고정 날짜(DAY)는 기기 오늘이 아니라 묻는 날짜 판정을 끈다. 그 판정은 todo-cache.test가 본다
  useQuery({ ...useGetTodoSummaryQueryOptions({ date: DAY, userId: OWNER_ID }), enabled: true });
  useQuery(useGetTodoOverviewQueryOptions());
  useQuery(useGetTodoCategoriesQueryOptions());
  useQuery(useGetFriendTodosQueryOptions({ friendUserId: FRIEND_ID, date: DAY }));
  return null;
}

function CalendarProbe() {
  // MyCalendar처럼 data와 isError만 읽는다
  const query = useQuery(useGetDailyCompletionsQueryOptions({ month: MONTH }));
  return query.isError || query.data == null ? null : null;
}

function ListProbe() {
  // TodoList처럼 목록 data와 dataUpdatedAt을 읽는다
  const list = useQuery(useGetTodosByDateQueryOptions({ date: DAY }));
  return list.data == null || list.dataUpdatedAt < 0 ? null : null;
}

function DetailProbe() {
  const detail = useQuery(useGetTodoDetailsQueryOptions({ todoId: 1 }));
  return detail.data == null ? null : null;
}

/** 되돌릴 시간이 지나 보낸 삭제. 요청과 다시 받기는 응답이 와야 끝난다 */
function useSendDeletion() {
  const queryClient = useQueryClient();
  const todoDeletionSession = useTodoDeletionSession();

  const requireTodo = (todoId: number) => {
    const todo = findCachedTodo(queryClient, { todoId });
    if (todo == null) {
      throw new Error(`할 일 ${todoId}이 목록에 없다`);
    }
    return todo;
  };
  const send = (target: TodoDeletionTarget) => {
    todoDeletionSession.hold(target, { holdMs: MINUTE_MS });
    return todoDeletionSession.flush();
  };

  return {
    deleteTodo: (todoId: number, scope?: TodoEditScope) =>
      send({ kind: 'todo', todo: requireTodo(todoId), ...(scope != null && { scope }) }),
    deleteSubTodo: (todoId: number, subTodoId: number) => {
      const todo = requireTodo(todoId);
      const subTodo = TodoPolicy.findSubTodo(todo, subTodoId);
      if (subTodo == null) {
        throw new Error(`하위 할 일 ${subTodoId}이 목록에 없다`);
      }
      return send({ kind: 'sub-todo', todo, subTodo });
    },
  };
}

function useTodoWrites() {
  return {
    ...useSendDeletion(),
    createTodo: useMutation(useCreateTodoMutationOptions()),
    createRecurringTodo: useMutation(useCreateRecurringTodoMutationOptions()),
    stopTodoSeries: useMutation(useStopTodoSeriesMutationOptions()),
    toggleTodo: useMutation(useToggleTodoMutationOptions()),
    reorderTodo: useMutation(useReorderTodoMutationOptions()),
    updateTodo: useMutation(useUpdateTodoMutationOptions()),
    updateSchedule: useMutation(useUpdateTodoScheduleMutationOptions()),
    changeCategory: useMutation(useChangeTodoCategoryMutationOptions()),
    addSubTodo: useMutation(useAddSubTodoMutationOptions()),
    toggleSubTodo: useMutation(useToggleSubTodoMutationOptions()),
    updateSubTodo: useMutation(useUpdateSubTodoMutationOptions()),
    reorderSubTodos: useMutation(useReorderSubTodosMutationOptions()),
  };
}
type TodoWrites = ReturnType<typeof useTodoWrites>;

async function renderFeed() {
  const server = createTodoServer();
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async (url, options) => ok(server.get(url, options?.params)));
  /** 쓰기 응답을 붙잡아 두었다가 settle로 돌려준다. 서버 상태는 요청을 받는 순간 바뀐다 */
  const heldWrites: Array<() => void> = [];
  const failing = { next: false };
  const holdWrite =
    (method: 'post' | 'patch' | 'delete') =>
    (url: string, bodyOrOptions?: unknown): Promise<Result<unknown, ApiError>> => {
      // 거절한 쓰기는 서버 상태를 바꾸지 않는다
      const result = failing.next
        ? fail(createTodoApiError())
        : ok(server.write(method, url, method === 'delete' ? undefined : bodyOrOptions));
      failing.next = false;
      const pending = createPendingResponse<Result<unknown, ApiError>>(result);
      heldWrites.push(pending.settle);
      return pending.response;
    };
  httpClient.post.mockImplementation(holdWrite('post'));
  httpClient.patch.mockImplementation(holdWrite('patch'));
  httpClient.delete.mockImplementation(holdWrite('delete'));
  // 운영처럼 5분 동안 신선해 붙을 때 다시 받지 않는다
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
  });
  const renders = { calendar: 0, list: 0 };
  const current: { writes: TodoWrites | null } = { writes: null };
  const analytics = createAnalyticsStub();

  function WritesProbe({ onRender }: { onRender: (writes: TodoWrites) => void }) {
    onRender(useTodoWrites());
    return null;
  }

  const di = createTestDi({ ports: { httpClient, queryClient, analytics } });

  await renderScreen(
    <>
      <Profiler id="calendar" onRender={() => (renders.calendar += 1)}>
        <CalendarProbe />
      </Profiler>
      <Profiler id="list" onRender={() => (renders.list += 1)}>
        <ListProbe />
      </Profiler>
      <DetailProbe />
      <WatchedQueries />
      <WritesProbe
        onRender={(writes) => {
          current.writes = writes;
        }}
      />
    </>,
    { di, withLocalDate: true },
  );
  await act(deliverQueryNotifications);

  const names = new Map(Object.entries(WATCHED).map(([name, key]) => [hashKey(key), name]));
  const refetched: string[] = [];
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'fetch') {
      refetched.push(names.get(event.query.queryHash) ?? event.query.queryHash);
    }
  });
  renders.calendar = 0;
  renders.list = 0;

  const writes = () => {
    if (current.writes == null) {
      throw new Error('WritesProbe가 렌더되지 않았다');
    }
    return current.writes;
  };
  /** 누른 직후(낙관적 값) → 서버 응답 → 다시 받은 응답을 단계별로 흘린다 */
  async function tap(start: (writes: TodoWrites) => Promise<unknown>) {
    await act(async () => {
      start(writes()).catch(noop);
      await deliverQueryNotifications();
    });
  }
  async function settleWrites() {
    await act(async () => {
      for (const settle of heldWrites.splice(0)) {
        settle();
      }
      await deliverQueryNotifications();
    });
  }
  /** 보낸 순서와 다르게 응답이 오게 몇 번째 쓰기만 돌려준다 */
  async function settleWrite(index: number) {
    await act(async () => {
      heldWrites[index]?.();
      await deliverQueryNotifications();
    });
  }
  function failNextWrite() {
    failing.next = true;
  }
  const listTodo = (todoId: number) =>
    queryClient
      .getQueryData(TODO_QUERY_KEYS.listByDate({ date: DAY }))
      ?.todos.find((todo) => todo.id === todoId);
  const calendarDay = () =>
    queryClient
      .getQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: MONTH }))
      ?.completions.find((completion) => completion.date === DAY);
  const detailTodo = () => queryClient.getQueryData(TODO_QUERY_KEYS.detail({ todoId: 1 }))?.todo;

  return {
    di,
    server,
    queryClient,
    analytics,
    renders,
    refetched: () => uniq(refetched).sort(),
    tap,
    settleWrites,
    settleWrite,
    failNextWrite,
    listTodo,
    calendarDay,
    detailTodo,
  };
}

describe('할 일 쓰기 뒤 다시 받는 조회', () => {
  it.each<{ path: string; start: (writes: TodoWrites) => Promise<unknown>; expected: string[] }>([
    {
      path: '할 일 체크',
      start: (w) => w.toggleTodo.mutateAsync({ todoId: 1, body: { completed: true }, date: DAY }),
      // 서버가 완료로 감사 가능 여부(permissions.canThank)를 다시 정한다
      expected: ['detail:1', 'widget:day'],
    },
    {
      path: '할 일 체크 풀기',
      start: (w) => w.toggleTodo.mutateAsync({ todoId: 3, body: { completed: false }, date: DAY }),
      expected: ['overview', 'widget:day'],
    },
    {
      path: '할 일 만들기',
      start: (w) =>
        w.createTodo.mutateAsync({
          ...PLAIN_TODO_CREATION,
          values: createTodoFormValues({ title: '새 할 일', startDate: DAY }),
        }),
      expected: ['widget:day'],
    },
    {
      path: '할 일 지우기',
      start: (w) => w.deleteTodo(2),
      expected: ['overview', 'widget:day'],
    },
    {
      path: '할 일 순서 바꾸기',
      start: (w) =>
        w.reorderTodo.mutateAsync({
          todoId: 2,
          input: { targetTodoId: 1, position: 'before' },
          date: DAY,
          todoIds: [2, 1],
        }),
      expected: ['list:day', 'widget:day'],
    },
    {
      path: '제목 고치기',
      start: (w) => w.updateTodo.mutateAsync({ todoId: 1, fields: { title: '새 제목' } }),
      expected: ['list:day', 'widget:day'],
    },
    {
      path: '날짜 옮기기',
      start: (w) =>
        w.updateTodo.mutateAsync({ todoId: 1, fields: { startDate: MOVED_DAY, endDate: null } }),
      expected: ['calendar:month', 'calendar:next-month', 'list:day', 'widget:day'],
    },
    {
      path: '시각 바꾸기',
      start: (w) =>
        w.updateSchedule.mutateAsync({
          todoId: 1,
          input: { startDate: DAY, endDate: null, scheduledTime: '10:00', isAllDay: false },
        }),
      expected: ['list:day', 'widget:day'],
    },
    {
      path: '카테고리 바꾸기',
      start: (w) => w.changeCategory.mutateAsync({ todoId: 1, input: { categoryId: 2 } }),
      expected: ['calendar:month', 'categories', 'list:day', 'widget:day'],
    },
    {
      path: '미완료 할 일에 하위 항목 더하기',
      start: (w) => w.addSubTodo.mutateAsync({ todoId: 1, title: '새 항목', date: DAY }),
      expected: [],
    },
    {
      path: '끝낸 할 일에 하위 항목 더하기',
      start: (w) => w.addSubTodo.mutateAsync({ todoId: 3, title: '새 항목', date: DAY }),
      expected: ['overview', 'widget:day'],
    },
    {
      path: '하위 항목 체크',
      start: (w) =>
        w.toggleSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, isCompleted: true, date: DAY }),
      expected: [],
    },
    {
      path: '하위 항목 제목 고치기',
      start: (w) =>
        w.updateSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, title: '바꾼 항목', date: DAY }),
      expected: [],
    },
    {
      path: '하위 항목 지우기',
      start: (w) => w.deleteSubTodo(1, 12),
      expected: [],
    },
    {
      path: '하위 항목 순서 바꾸기',
      start: (w) => w.reorderSubTodos.mutateAsync({ todoId: 1, subTodoIds: [12, 11], date: DAY }),
      expected: [],
    },
  ])(
    '$path: 바뀐 조회만 다시 받고 다른 날짜·친구·안 바뀐 카테고리는 그대로 둔다',
    async ({ start, expected }) => {
      // Given
      const { refetched, tap, settleWrites } = await renderFeed();

      // When
      await tap(start);
      await settleWrites();

      // Then
      expect(refetched()).toEqual(expected);
    },
  );
});

describe('할 일 쓰기의 낙관적 값과 렌더', () => {
  it('체크하면 행·상세·달력 점이 바로 바뀌고 달력은 한 번만 그린다', async () => {
    // Given
    const { renders, tap, settleWrites, listTodo, calendarDay, detailTodo } = await renderFeed();

    // When
    await tap((w) => w.toggleTodo.mutateAsync({ todoId: 1, body: { completed: true }, date: DAY }));

    // Then
    expect(listTodo(1)?.completed).toBe(true);
    expect(detailTodo()?.completed).toBe(true);
    expect(calendarDay()?.completedTodos).toBe(2);

    // When
    await settleWrites();

    // Then
    expect(renders.calendar).toBe(1);
  });

  it('하위 항목을 체크하면 행과 상세의 "2/2"가 바로 맞고 달력은 다시 그리지 않는다', async () => {
    // Given
    const { renders, tap, settleWrites, listTodo, detailTodo, server } = await renderFeed();

    // When
    await tap((w) =>
      w.toggleSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, isCompleted: true, date: DAY }),
    );
    const optimistic = {
      row: SubTodoPolicy.getSubTodoStats(listTodo(1)?.subTodos ?? []),
      detail: SubTodoPolicy.getSubTodoStats(detailTodo()?.subTodos ?? []),
    };
    await settleWrites();

    // Then
    expect(optimistic).toEqual({
      row: { total: 2, completed: 2 },
      detail: { total: 2, completed: 2 },
    });
    expect(SubTodoPolicy.getSubTodoStats(listTodo(1)?.subTodos ?? [])).toEqual(
      server.find(1)?.itemStats,
    );
    expect(renders).toEqual({ calendar: 0, list: 1 });
  });

  it('끝낸 할 일에 항목을 더하면 행의 완료가 풀리고 달력 점이 바로 줄어든다', async () => {
    // Given
    const { tap, settleWrites, listTodo, calendarDay, server } = await renderFeed();

    // When
    await tap((w) => w.addSubTodo.mutateAsync({ todoId: 3, title: '새 항목', date: DAY }));

    // Then
    expect(listTodo(3)?.completed).toBe(false);
    expect(calendarDay()?.completedTodos).toBe(0);

    // When
    await settleWrites();

    // Then
    expect(listTodo(3)?.completed).toBe(server.find(3)?.completed);
    expect(listTodo(3)?.subTodos.every((subTodo) => subTodo.id > 0)).toBe(true);
  });
});

describe('할 일 쓰기와 한 해 완료 기록', () => {
  const YEAR_KEY = TODO_QUERY_KEYS.completionsByYear({ year: createDateKey('2026-01-01') });

  /** 한 해 보기를 열어 둔 적이 있어 그 기록이 캐시에 있다. 값은 받아 둔 달과 같다 */
  async function renderFeedWithYear() {
    const feed = await renderFeed();
    feed.queryClient.setQueryData(
      YEAR_KEY,
      feed.queryClient.getQueryData(TODO_QUERY_KEYS.completionsByMonth({ month: MONTH })),
    );
    const yearDay = () =>
      feed.queryClient
        .getQueryData(YEAR_KEY)
        ?.completions.find((completion) => completion.date === DAY);
    return { ...feed, yearDay };
  }

  it('체크하면 한 해의 그날도 달과 같이 바뀌고, 실패하면 함께 돌아온다', async () => {
    // Given
    const { tap, settleWrites, failNextWrite, calendarDay, yearDay } = await renderFeedWithYear();
    const before = yearDay();
    failNextWrite();

    // When
    await tap((w) => w.toggleTodo.mutateAsync({ todoId: 1, body: { completed: true }, date: DAY }));
    const optimistic = yearDay();
    const optimisticMonth = calendarDay();
    await settleWrites();

    // Then
    expect(optimistic?.completedTodos).toBe((before?.completedTodos ?? 0) + 1);
    expect(optimistic).toEqual(optimisticMonth);
    expect(yearDay()).toEqual(before);
  });

  it('지우고 보내기 전에도 한 해의 그날에서 빠진다', async () => {
    // Given
    const { di, listTodo, yearDay } = await renderFeedWithYear();
    const todo = listTodo(1);
    if (todo == null) {
      throw new Error('할 일 1이 목록에 없다');
    }
    const totalBefore = yearDay()?.totalTodos ?? 0;

    // When
    await act(async () =>
      di.todoDeletionSession.hold({ kind: 'todo', todo }, { holdMs: MINUTE_MS }),
    );

    // Then
    expect(yearDay()?.totalTodos).toBe(totalBefore - 1);
    di.todoDeletionSession.dispose();
  });
});

describe('할 일 쓰기의 되돌리기와 겹친 쓰기', () => {
  it('지우고 보내기 전에 화면들이 다시 받아도 서버에 남은 할 일이 돌아오지 않는다', async () => {
    // Given
    const { di, server, queryClient, listTodo, calendarDay } = await renderFeed();
    const todo = listTodo(1);
    if (todo == null) {
      throw new Error('할 일 1이 목록에 없다');
    }
    const totalBefore = calendarDay()?.totalTodos ?? 0;
    await act(async () =>
      di.todoDeletionSession.hold({ kind: 'todo', todo }, { holdMs: MINUTE_MS }),
    );

    // When
    await act(async () => {
      await queryClient.invalidateQueries();
      await deliverQueryNotifications();
    });

    // Then
    expect(server.find(1)).toBeDefined();
    expect(listTodo(1)).toBeUndefined();
    expect(listTodo(2)).toBeDefined();
    expect(calendarDay()?.totalTodos).toBe(totalBefore - 1);
    expect(queryClient.getQueryState(TODO_QUERY_KEYS.detail({ todoId: 1 }))?.status).toBe('error');
    di.todoDeletionSession.dispose();
  });

  it('하위 할 일을 지우고 보내기 전에 제목을 고치거나 다시 받아도 그 항목이 돌아오지 않는다', async () => {
    // Given
    const { di, queryClient, tap, settleWrites, listTodo, detailTodo } = await renderFeed();
    const todo = listTodo(1);
    const subTodo = todo?.subTodos.find(({ id }) => id === 12);
    if (todo == null || subTodo == null) {
      throw new Error('하위 할 일 12가 목록에 없다');
    }
    const getShownIds = () => ({
      row: listTodo(1)?.subTodos.map(({ id }) => id),
      detail: detailTodo()?.subTodos.map(({ id }) => id),
    });
    await act(async () =>
      di.todoDeletionSession.hold({ kind: 'sub-todo', todo, subTodo }, { holdMs: MINUTE_MS }),
    );

    // When
    await tap((w) => w.updateTodo.mutateAsync({ todoId: 1, fields: { title: '새 제목' } }));
    await settleWrites();

    // Then
    expect(detailTodo()?.title).toBe('새 제목');
    expect(getShownIds()).toEqual({ row: [11], detail: [11] });

    // When
    await act(async () => {
      await queryClient.invalidateQueries();
      await deliverQueryNotifications();
    });

    // Then
    expect(getShownIds()).toEqual({ row: [11], detail: [11] });
    di.todoDeletionSession.dispose();
  });

  it('체크가 실패하면 행·상세·달력 점이 모두 돌아오고 서버 값으로 다시 맞춘다', async () => {
    // Given
    const { tap, settleWrites, failNextWrite, listTodo, calendarDay, detailTodo, refetched } =
      await renderFeed();
    failNextWrite();
    await tap((w) => w.toggleTodo.mutateAsync({ todoId: 1, body: { completed: true }, date: DAY }));

    // When
    await settleWrites();

    // Then
    expect({
      row: listTodo(1)?.completed,
      detail: detailTodo()?.completed,
      calendar: calendarDay()?.completedTodos,
    }).toEqual({ row: false, detail: false, calendar: 1 });
    expect(refetched()).toEqual(['calendar:month', 'detail:1', 'list:day', 'widget:day']);
  });

  it('하위 항목 체크가 실패하면 행과 상세의 진행 숫자가 함께 돌아온다', async () => {
    // Given
    const { tap, settleWrites, failNextWrite, listTodo, detailTodo } = await renderFeed();
    failNextWrite();
    await tap((w) =>
      w.toggleSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, isCompleted: true, date: DAY }),
    );

    // When
    await settleWrites();

    // Then
    expect({
      row: SubTodoPolicy.getSubTodoStats(listTodo(1)?.subTodos ?? []),
      detail: SubTodoPolicy.getSubTodoStats(detailTodo()?.subTodos ?? []),
    }).toEqual({ row: { total: 2, completed: 1 }, detail: { total: 2, completed: 1 } });
  });

  it('같은 항목을 연달아 눌러 응답이 거꾸로 와도 마지막에 서버 값으로 맞춘다', async () => {
    // Given
    const { tap, settleWrite, listTodo, server } = await renderFeed();
    await tap((w) =>
      w.toggleSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, isCompleted: true, date: DAY }),
    );
    await tap((w) =>
      w.toggleSubTodo.mutateAsync({ todoId: 1, subTodoId: 11, isCompleted: false, date: DAY }),
    );

    // When
    await settleWrite(1);
    const whileFirstPending = listTodo(1)?.subTodos.find((subTodo) => subTodo.id === 11);
    await settleWrite(0);

    // Then
    expect(whileFirstPending?.completed).toBe(false);
    expect(listTodo(1)?.subTodos.find((subTodo) => subTodo.id === 11)?.completed).toBe(
      server.find(1)?.items.find((each) => each.id === 11)?.completed,
    );
  });

  it('체크를 기다리는 동안 제목 저장이 끝나도 목록을 다시 받지 않아 체크가 되돌아가지 않는다', async () => {
    // Given
    const { tap, settleWrite, listTodo, refetched } = await renderFeed();
    await tap((w) => w.toggleTodo.mutateAsync({ todoId: 2, body: { completed: true }, date: DAY }));
    await tap((w) => w.updateTodo.mutateAsync({ todoId: 1, fields: { title: '새 제목' } }));

    // When
    await settleWrite(1);

    // Then
    expect(listTodo(2)?.completed).toBe(true);
    expect(refetched()).toEqual([]);

    // When
    await settleWrite(0);

    // Then
    expect(listTodo(1)?.title).toBe('새 제목');
    expect(listTodo(2)?.completed).toBe(true);
  });

  it.each<{ path: string; start: (writes: TodoWrites) => Promise<unknown> }>([
    {
      path: '반복 할 일 만들기',
      start: (w) =>
        w.createRecurringTodo.mutateAsync({
          ...PLAIN_TODO_CREATION,
          values: {
            ...createTodoFormValues({ title: '매주 할 일', startDate: DAY }),
            repeat: WEEKLY,
          },
        }),
    },
    {
      path: '이후 회차까지 제목 고치기',
      start: (w) =>
        w.updateTodo.mutateAsync({
          todoId: 1,
          fields: { title: '새 제목' },
          options: { scope: 'THIS_AND_FOLLOWING' },
        }),
    },
    {
      path: '이후 회차까지 카테고리 바꾸기',
      start: (w) =>
        w.changeCategory.mutateAsync({
          todoId: 1,
          input: { categoryId: 2 },
          scope: 'THIS_AND_FOLLOWING',
        }),
    },
    {
      path: '이후 회차까지 시각 바꾸기',
      start: (w) =>
        w.updateSchedule.mutateAsync({
          todoId: 1,
          input: { startDate: DAY, endDate: null, scheduledTime: '10:00', isAllDay: false },
          scope: 'THIS_AND_FOLLOWING',
        }),
    },
    {
      path: '이후 회차까지 지우기',
      start: (w) => w.deleteTodo(3, 'THIS_AND_FOLLOWING'),
    },
    {
      path: '반복 끝내기',
      start: (w) => w.stopTodoSeries.mutateAsync({ todoId: 1 }),
    },
  ])(
    '체크를 기다리는 동안 $path가 끝나도 목록은 체크가 끝난 뒤에 다시 받는다',
    async ({ start }) => {
      // Given
      const { tap, settleWrite, listTodo, refetched } = await renderFeed();
      await tap((w) =>
        w.toggleTodo.mutateAsync({ todoId: 2, body: { completed: true }, date: DAY }),
      );
      await tap(start);

      // When
      await settleWrite(1);

      // Then
      expect(listTodo(2)?.completed).toBe(true);
      expect(refetched()).not.toContain('list:day');

      // When
      await settleWrite(0);

      // Then
      expect(listTodo(2)?.completed).toBe(true);
      expect(refetched()).toContain('list:day');
    },
  );

  it('이후 회차까지 지우면 삭제와 반복 삭제를 범위와 함께 한 번씩 남긴다', async () => {
    // Given
    const { tap, settleWrites, analytics } = await renderFeed();

    // When
    await tap((w) => w.deleteTodo(3, 'THIS_AND_FOLLOWING'));
    await settleWrites();

    // Then
    expect(getTrackedEvents(analytics, 'todo_deleted')).toEqual([{ todo_id: 3 }]);
    expect(getTrackedEvents(analytics, 'todo_series_deleted')).toEqual([
      { scope: 'THIS_AND_FOLLOWING' },
    ]);
  });

  it('반복을 끝내면 반복 끝내기를 한 번 남긴다', async () => {
    // Given
    const { tap, settleWrites, analytics } = await renderFeed();

    // When
    await tap((w) => w.stopTodoSeries.mutateAsync({ todoId: 1 }));
    await settleWrites();

    // Then
    expect(getTrackedEvents(analytics, 'todo_series_stopped')).toHaveLength(1);
    expect(getTrackedEvents(analytics, 'todo_deleted')).toEqual([]);
  });
});

const WEEK = { startDate: createDateKey('2026-03-02'), endDate: createDateKey('2026-03-08') };
const BLUE = '#3B82F6';
const RED = '#EF4444';
const EXISTING = createTodoDto({
  id: 1,
  startDate: DAY,
  category: createTodoCategorySummaryDto({ id: 2, name: '업무', color: RED, sortOrder: 1 }),
});
const CREATED = createTodoDto({ id: 501, title: '새 할 일', startDate: DAY, sortOrder: 1 });
const VALUES = createTodoFormValues({ title: '새 할 일', startDate: DAY });

function completionsDto(range: { startDate: string; endDate: string }, hasCreated: boolean) {
  return createDailyCompletionsDto({
    completions: [
      {
        date: DAY,
        totalTodos: hasCreated ? 2 : 1,
        completedTodos: 0,
        isComplete: false,
        completionRate: 0,
        // 서버는 GROUP BY 순서로 색을 모아 목록 순서와 다를 수 있다
        categoryColors: hasCreated ? [BLUE, RED] : [RED],
        categoryBreakdown: (hasCreated ? [RED, BLUE] : [RED]).map((color, index) => ({
          categoryId: index + 1,
          color,
          totalTodos: 1,
          completedTodos: 0,
        })),
      },
    ],
    totalCompleteDays: 0,
    dateRange: range,
  });
}

function respondAsServer(
  url: string,
  params: Record<string, unknown> | undefined,
  hasCreated: boolean,
) {
  if (url === 'v1/todo-categories') {
    return ok(createTodoCategoryListDto());
  }
  if (url === 'v1/daily-completions') {
    return ok(completionsDto(getCompletionMonthRange(MONTH), hasCreated));
  }
  if (url === 'v1/todos/overview') {
    return ok({ hasTodo: true, hasCompletedTodo: false, hasActiveRepeat: false });
  }
  if (url === 'v1/todos/summary') {
    return ok({
      date: DAY,
      totalTodos: hasCreated ? 2 : 1,
      completedTodos: 0,
      completionRate: 0,
      isComplete: false,
      currentStreak: 0,
      topTodos: [],
    });
  }
  return ok(createTodoListResponseDto({ items: hasCreated ? [EXISTING, CREATED] : [EXISTING] }));
}

function FeedCalendarProbe() {
  // MyCalendar처럼 data와 isError만 읽는다
  const query = useQuery(useGetDailyCompletionsQueryOptions({ month: MONTH }));
  return query.isError || query.data == null ? null : null;
}

function FeedListProbe() {
  // TodoList처럼 목록·카테고리 data와 dataUpdatedAt을 읽는다
  const categories = useQuery(useGetTodoCategoriesQueryOptions());
  const list = useQuery(useGetTodosByDateQueryOptions({ date: DAY }));
  return categories.data == null || list.data == null || list.dataUpdatedAt < 0 ? null : null;
}

function BackgroundProbe() {
  // 위젯 동기화·시작 체크리스트가 피드 뒤에서 붙들고 있는 조회
  // 고정 날짜(DAY)는 기기 오늘이 아니라 묻는 날짜 판정을 끈다. 그 판정은 todo-cache.test가 본다
  useQuery({ ...useGetTodoSummaryQueryOptions({ date: DAY, userId: OWNER_ID }), enabled: true });
  useQueries(useGetDailyCompletionsInRangeQueriesOptions(WEEK));
  useQuery(useGetTodoOverviewQueryOptions());
  return null;
}

type CreateTodo = ReturnType<typeof useCreateTodo>['mutateAsync'];

function useCreateTodo() {
  return useMutation(useCreateTodoMutationOptions());
}

async function renderCreateFeed() {
  const httpClient = createHttpClientStub();
  const server = { hasCreated: false };
  const heldGets: Array<() => void> = [];
  httpClient.get.mockImplementation(async (url, options) => {
    const response = respondAsServer(url, options?.params, server.hasCreated);
    if (!server.hasCreated) {
      return response;
    }
    // 만든 뒤 다시 받는 응답은 붙잡아 두었다가 따로 돌려 렌더를 단계별로 센다
    const pending = createPendingResponse(response);
    heldGets.push(pending.settle);
    return pending.response;
  });
  const created = createPendingResponse<Result<unknown, ApiError>>(
    ok({ message: 'ok', todo: CREATED }),
  );
  const failed = createPendingResponse<Result<unknown, ApiError>>(fail(createTodoApiError()));
  let createResponse = created;
  httpClient.post.mockImplementation(() => {
    server.hasCreated = createResponse === created;
    return createResponse.response;
  });
  // 운영처럼 5분 동안 신선해 붙을 때 다시 받지 않는다
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: 5 * MINUTE_MS } },
  });
  const renders = { calendar: 0, list: 0 };
  const mutation: { createTodo: CreateTodo | null } = { createTodo: null };

  function MutationProbe({ onRender }: { onRender: (createTodo: CreateTodo) => void }) {
    onRender(useCreateTodo().mutateAsync);
    return null;
  }

  await renderScreen(
    <>
      <Profiler id="calendar" onRender={() => (renders.calendar += 1)}>
        <FeedCalendarProbe />
      </Profiler>
      <Profiler id="list" onRender={() => (renders.list += 1)}>
        <FeedListProbe />
      </Profiler>
      <BackgroundProbe />
      <MutationProbe
        onRender={(createTodo) => {
          mutation.createTodo = createTodo;
        }}
      />
    </>,
    { di: createTestDi({ ports: { httpClient, queryClient } }), withLocalDate: true },
  );
  await act(deliverQueryNotifications);

  const refetched: string[] = [];
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'fetch') {
      refetched.push(event.query.queryHash);
    }
  });
  renders.calendar = 0;
  renders.list = 0;
  httpClient.get.mockClear();

  /** 사용자가 저장을 누르고 → 서버가 답하고 → 다시 받은 응답이 오는 세 단계를 따로 그린다 */
  async function addTodo() {
    await act(async () => {
      mutation.createTodo?.({ values: VALUES, ...PLAIN_TODO_CREATION }).catch(noop);
      await deliverQueryNotifications();
    });
    await act(async () => {
      createResponse.settle();
      await deliverQueryNotifications();
    });
    await act(async () => {
      for (const settle of heldGets.splice(0)) {
        settle();
      }
      await deliverQueryNotifications();
    });
  }

  function failCreate() {
    createResponse = failed;
  }

  return { httpClient, queryClient, renders, refetched, addTodo, failCreate };
}

describe('할 일을 만든 뒤 다시 받는 조회', () => {
  it('하루짜리를 만들면 서버만 아는 위젯 요약만 다시 받고 달력은 낙관적 반영 한 번만 그린다', async () => {
    // Given
    const { httpClient, renders, refetched, addTodo } = await renderCreateFeed();

    // When
    await addTodo();

    // Then
    expect(refetched).toEqual([
      hashKey(TODO_QUERY_KEYS.widgetSummaryByDate({ date: DAY, userId: OWNER_ID })),
    ]);
    expect(httpClient.get).toHaveBeenCalledTimes(1);
    expect(renders).toEqual({ calendar: 1, list: 2 });
  });

  it('만들기가 실패하면 고친 날짜 목록과 그날 달력 범위를 서버 값으로 다시 맞춘다', async () => {
    // Given
    const { queryClient, refetched, addTodo, failCreate } = await renderCreateFeed();
    failCreate();

    // When
    await addTodo();

    // Then
    expect(refetched).toEqual(
      expect.arrayContaining([
        hashKey(TODO_QUERY_KEYS.listByDate({ date: DAY })),
        hashKey(TODO_QUERY_KEYS.completionsByMonth({ month: MONTH })),
      ]),
    );
    expect(queryClient.getQueryData(TODO_QUERY_KEYS.listByDate({ date: DAY }))?.todos).toHaveLength(
      1,
    );
  });
});
