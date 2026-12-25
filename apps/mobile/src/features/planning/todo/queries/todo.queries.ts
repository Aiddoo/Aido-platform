import { PAGE_SIZE } from '@aido/api/vocabulary';
import { useTodoApi, useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { PERSISTED_QUERY_OPTIONS } from '@src/shared/constants/query-persistence';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import { readLocalDateState } from '@src/shared/date/clock';
import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { t } from '@src/shared/i18n';
import { queryOptions, usePrefetchQuery } from '@tanstack/react-query';
import { keyBy, orderBy, take, uniqBy } from 'es-toolkit';

import type { TodoApi } from '../apis/todo.api';
import { UPCOMING_TODO_WINDOW_DAYS } from '../constants/todo.constants';
import {
  type CompletionsByDate,
  DailyCompletionPolicy,
  type DailyCompletionRange,
  type DailyCompletionsResult,
  type DailyCompletionSummary,
  getCompletionMonthRange,
  getCompletionMonthsCovering,
  getCompletionYearRange,
} from '../domains/daily-completion.model';
import {
  type FriendTodoCategoryGroup,
  FriendTodoListPolicy,
  type FriendTodoListResult,
} from '../domains/friend-todo.model';
import { type TodoDeletion, TodoDeletionPolicy } from '../domains/todo-deletion.model';
import { type TodoDetails, TodoDetailsPolicy } from '../domains/todo-details.model';
import { TodoListPolicy, type TodoListResult } from '../domains/todo-list.model';
import type { TodoOverview } from '../domains/todo-overview.model';
import type { TodoSummary } from '../domains/todo-summary.model';
import { createTodoUnavailableError } from '../domains/todo.error';
import type { Todo } from '../domains/todo.model';
import type { TodoDeletionSession } from '../services/todo-deletion.session';
import {
  getTodoSummaryRefetchInterval,
  isTodoSummaryDateRequestable,
  shouldPersistCompletionMonth,
  shouldPersistTodosByDate,
} from './todo-cache';
import { TODO_QUERY_KEYS } from './todo-query-keys';

/** 내 할 일을 읽는 조회가 함께 쓰는 것. 지우기로 한 할 일은 응답에서 뺀다 */
interface TodoReadPorts {
  todoApi: TodoApi;
  todoDeletionSession: TodoDeletionSession;
}

function useTodoReadPorts(): TodoReadPorts {
  const todoApi = useTodoApi();
  const todoDeletionSession = useTodoDeletionSession();

  return { todoApi, todoDeletionSession };
}

function withoutDeletedTodos(list: TodoListResult, deletions: readonly TodoDeletion[]) {
  return TodoListPolicy.withoutDeletedTodos(list, deletions);
}

/** 하루를 이어 받는 쪽 수의 한도(2,000개). 커서가 끝나지 않아도 끝없이 묻지 않는다 */
const TODO_DAY_MAX_PAGES = 10;

type ReadTodoPage = (page: { cursor?: number; size: number }) => Promise<TodoListResult>;

/** 하루를 끝까지 이어 받는다. 끝에 닿지 못하면 `hasNext`를 남겨 그날의 개수를 목록으로 세지 않게 한다 */
async function readDayTodos(readPage: ReadTodoPage): Promise<TodoListResult> {
  const todos: Todo[] = [];
  // 쪽 사이에 순서가 바뀌면 같은 할 일이 두 쪽에 온다
  const toDayTodos = (rest: Pick<TodoListResult, 'hasNext' | 'nextCursor'>): TodoListResult => ({
    todos: uniqBy(todos, (todo) => todo.id),
    ...rest,
  });
  let cursor: number | undefined;

  for (let pageCount = 0; pageCount < TODO_DAY_MAX_PAGES; pageCount += 1) {
    const page = await readPage({ cursor, size: PAGE_SIZE.MAX });
    // 이어 받은 쪽이 비면 커서로 쓴 할 일이 그 사이 지워진 것이라 끝인지 알 수 없다
    if (cursor != null && page.todos.length === 0) {
      return toDayTodos({ hasNext: true, nextCursor: null });
    }
    todos.push(...page.todos);
    if (!page.hasNext || page.nextCursor == null) {
      return toDayTodos({ hasNext: false, nextCursor: null });
    }
    cursor = page.nextCursor;
  }

  return toDayTodos({ hasNext: true, nextCursor: cursor ?? null });
}

function todosByDateQueryOptions(
  { todoApi, todoDeletionSession }: TodoReadPorts,
  { date, todayKey }: { date: DateKey; todayKey: DateKey },
) {
  return queryOptions({
    queryKey: TODO_QUERY_KEYS.listByDate({ date }),
    queryFn: ({ signal }) =>
      todoDeletionSession.read(
        () =>
          readDayTodos(async (page) =>
            unwrap(await todoApi.getTodos({ startDate: date, endDate: date, ...page }, signal)),
          ),
        withoutDeletedTodos,
      ),
    ...(shouldPersistTodosByDate({ date, todayKey }) && PERSISTED_QUERY_OPTIONS),
  });
}

export function useGetTodosByDateQueryOptions({ date }: { date: DateKey }) {
  const ports = useTodoReadPorts();
  const todayKey = useTodayKey();

  return todosByDateQueryOptions(ports, { date, todayKey });
}

/** 어제 목록에서 오늘로 가져올 할 일만 고른다. 어제 목록과 같은 키이고, 권하는 카드라 읽지 못해도 경계로 보내지 않는다 */
export function useGetCarryOverTodosQueryOptions() {
  const todayKey = useTodayKey();

  return queryOptions({
    ...useGetTodosByDateQueryOptions({ date: addDaysToDateKey(todayKey, -1) }),
    throwOnError: false,
    select: (list: TodoListResult) => TodoListPolicy.getCarryOverTodos(list, todayKey),
  });
}

/** 날짜가 누를 때 정해지는 곳(달력 칸)의 목록 조회 옵션. 화면의 목록 조회와 같은 옵션이다 */
export function useGetTodosByDateQueryOptionsFactory() {
  const ports = useTodoReadPorts();
  const todayKey = useTodayKey();
  return (date: DateKey) => todosByDateQueryOptions(ports, { date, todayKey });
}

function filterByRange(
  completions: readonly DailyCompletionSummary[],
  range: DailyCompletionRange,
): DailyCompletionSummary[] {
  return completions.filter(({ date }) => range.startDate <= date && date <= range.endDate);
}

function selectCompletionsByDate(data: DailyCompletionsResult): CompletionsByDate {
  return keyBy(data.completions, (completion) => completion.date);
}

/** 기간의 날만 골라 달력 쪽이 자기 날이 바뀐 때만 다시 그린다. 기간마다 다른 함수라 이 자리에서 만든다 */
function createSelectCompletionsByDate(range: DailyCompletionRange | undefined) {
  if (range == null) {
    return selectCompletionsByDate;
  }
  return (data: DailyCompletionsResult) =>
    selectCompletionsByDate({ ...data, completions: filterByRange(data.completions, range) });
}

/** 달 칸들의 결과에서 그 기간의 날만 날짜 순으로 고른다. 한 달이라도 아직 없으면 없음이다 */
function selectCompletionsInRange(
  months: readonly { data: DailyCompletionsResult | undefined }[],
  range: DailyCompletionRange,
): CompletionsByDate | undefined {
  const completions: DailyCompletionSummary[] = [];
  for (const { data } of months) {
    if (data == null) {
      return undefined;
    }
    completions.push(...data.completions);
  }
  // 두 달 칸이 겹치는 날은 같은 서버 값이라 어느 쪽을 남겨도 같다
  return keyBy(
    orderBy(filterByRange(completions, range), [(completion) => completion.date], ['asc']),
    (completion) => completion.date,
  );
}

function readDailyCompletions(
  { todoApi, todoDeletionSession }: TodoReadPorts,
  { startDate, endDate }: DailyCompletionRange,
  signal: AbortSignal,
) {
  return todoDeletionSession.read(
    async () => unwrap(await todoApi.getDailyCompletions(startDate, endDate, signal)),
    (data, deletions) => DailyCompletionPolicy.withoutDeletedTodos(data, deletions),
  );
}

function dailyCompletionsQueryOptions(
  ports: TodoReadPorts,
  { month, todayKey }: { month: DateKey; todayKey: DateKey },
) {
  return queryOptions({
    queryKey: TODO_QUERY_KEYS.completionsByMonth({ month }),
    queryFn: ({ signal }) => readDailyCompletions(ports, getCompletionMonthRange(month), signal),
    ...(shouldPersistCompletionMonth({ month, todayKey }) && PERSISTED_QUERY_OPTIONS),
  });
}

interface DailyCompletionsQueryInput {
  /** 받는 달(그 달 1일). 달마다 같은 키로 받아 달 안에서 날짜를 옮겨도 다시 묻지 않는다 */
  month: DateKey;
  /** 보여 줄 기간. 없으면 달 칸 전체다 */
  range?: DailyCompletionRange;
}

/** 한 달 칸의 완료 기록 */
export function useGetDailyCompletionsQueryOptions({ month, range }: DailyCompletionsQueryInput) {
  const ports = useTodoReadPorts();
  const todayKey = useTodayKey();

  return queryOptions({
    ...dailyCompletionsQueryOptions(ports, { month, todayKey }),
    select: createSelectCompletionsByDate(range),
  });
}

/** 한 해(그 해 1월 1일)의 완료 기록. 잠깐 훑는 큰 값이라 기기에 남기지 않는다 */
export function useGetYearlyCompletionsQueryOptions({ year }: { year: DateKey }) {
  const ports = useTodoReadPorts();

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.completionsByYear({ year }),
    queryFn: ({ signal }) => readDailyCompletions(ports, getCompletionYearRange(year), signal),
    select: selectCompletionsByDate,
  });
}

/** 기간을 덮는 달 키를 달력과 함께 쓰고(두 달에 걸치면 두 달) 기간 밖의 날은 `combine`으로 자른다 */
export function useGetDailyCompletionsInRangeQueriesOptions(range: DailyCompletionRange) {
  const ports = useTodoReadPorts();
  const todayKey = useTodayKey();

  return {
    queries: getCompletionMonthsCovering(range).map((month) =>
      dailyCompletionsQueryOptions(ports, { month, todayKey }),
    ),
    combine: (months: readonly { data: DailyCompletionsResult | undefined }[]) =>
      selectCompletionsInRange(months, range),
  };
}

/** 그 기간을 덮는 달 키를 미리 받는다. 덮는 달은 하나나 둘이라 첫 달과 끝 달을 넘기고, 한 달이면 같은 키라 한 번만 받는다 */
export function usePrefetchDailyCompletionsInRange(range: DailyCompletionRange) {
  const ports = useTodoReadPorts();
  const todayKey = useTodayKey();
  const [firstMonth, ...restMonths] = getCompletionMonthsCovering(range);
  const lastMonth = restMonths.at(-1) ?? firstMonth;

  usePrefetchQuery(dailyCompletionsQueryOptions(ports, { month: firstMonth, todayKey }));
  usePrefetchQuery(dailyCompletionsQueryOptions(ports, { month: lastMonth, todayKey }));
}

export function useGetFriendDailyCompletionsQueryOptions({
  friendUserId,
  month,
  range,
}: DailyCompletionsQueryInput & { friendUserId: string }) {
  const todoApi = useTodoApi();
  const { startDate, endDate } = getCompletionMonthRange(month);

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.friendCompletionsByRange({
      userId: friendUserId,
      startDate,
      endDate,
    }),
    queryFn: async ({ signal }) =>
      unwrap(await todoApi.getFriendDailyCompletions(friendUserId, startDate, endDate, signal)),
    select: createSelectCompletionsByDate(range),
  });
}

export function selectFriendTodoGroups(list: FriendTodoListResult): FriendTodoCategoryGroup[] {
  return FriendTodoListPolicy.groupByCategory(list);
}

/** 친구의 하루 머리에 적는 남은 수만 고른다 */
export function selectFriendRemainingCount(list: FriendTodoListResult): number {
  return FriendTodoListPolicy.getRemainingCount(list);
}

export function useGetFriendTodosQueryOptions({
  friendUserId,
  date,
}: {
  friendUserId: string;
  date: DateKey;
}) {
  const todoApi = useTodoApi();

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.friendListByDate({ userId: friendUserId, date }),
    queryFn: async ({ signal }) =>
      unwrap(
        await todoApi.getFriendTodos(
          friendUserId,
          { startDate: date, endDate: date, size: PAGE_SIZE.MAX },
          signal,
        ),
      ),
  });
}

/** 지우기로 한 할 일의 상세는 서버가 지운 뒤처럼 볼 수 없음으로 답하고, 지우기로 한 하위 할 일은 뺀다. 보던 상세의 값은 캐시에 남는다 */
function requireUndeletedDetails(details: TodoDetails, deletions: readonly TodoDeletion[]) {
  if (deletions.some((deletion) => TodoDeletionPolicy.isDeleted(deletion, details.todo))) {
    throw createTodoUnavailableError(t('errors:TODO_0801'));
  }
  return TodoDetailsPolicy.withTodo(
    details,
    TodoDeletionPolicy.withoutDeletedSubTodos(deletions, details.todo),
  );
}

function todoDetailsQueryOptions({ todoApi, todoDeletionSession }: TodoReadPorts, todoId: number) {
  return queryOptions({
    queryKey: TODO_QUERY_KEYS.detail({ todoId }),
    queryFn: ({ signal }) =>
      todoDeletionSession.read(
        async () => unwrap(await todoApi.getTodoDetails(todoId, signal)),
        requireUndeletedDetails,
      ),
    // 차단한 사람의 할 일을 보던 상세는 다시 받아 볼 수 없음 안내로 바뀐다
    meta: { refreshOnBlockChange: true },
  });
}

export function useGetTodoDetailsQueryOptions({ todoId }: { todoId: number }) {
  return todoDetailsQueryOptions(useTodoReadPorts(), todoId);
}

/** 할 일이 누를 때 정해지는 곳(알림 버튼)의 상세 조회 옵션. 화면의 상세 조회와 같은 옵션이다 */
export function useGetTodoDetailsQueryOptionsFactory() {
  const ports = useTodoReadPorts();
  return (todoId: number) => todoDetailsQueryOptions(ports, todoId);
}

/** 진행 중인 반복이 있는지만 고른다. 다른 칸이 바뀌어도 반복 안내는 다시 그리지 않는다 */
export function selectHasActiveRepeat(overview: TodoOverview): boolean {
  return overview.hasActiveRepeat;
}

/** 할 일이 하나라도 있는지(만들었거나 가져왔다)만 고른다. 첫 할 일을 권하는 안내가 다른 칸이 바뀌어도 다시 그리지 않는다 */
export function selectHasTodo(overview: TodoOverview): boolean {
  return overview.hasTodo;
}

/** 그날 목록에 할 일이 하나라도 있는지만 고른다 */
export function selectHasListedTodo(list: TodoListResult): boolean {
  return 0 < list.todos.length;
}

/** 반복 안내·시작 체크리스트가 각자 select로 고른다. 둘 다 화면 한쪽의 보조 정보라 실패해도 경계로 보내지 않고 그 안내만 뺀다 */
export function useGetTodoOverviewQueryOptions() {
  const todoApi = useTodoApi();

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.overview(),
    queryFn: async ({ signal }) => unwrap(await todoApi.getTodoOverview(signal)),
    throwOnError: false,
  });
}

/** 넣을 곳 여러 곳을 한 번에 읽는 곳(useSuspenseQueries)의 한도 조회 옵션. categoryId null은 아직 없는 새 카테고리다 */
export function useGetTodoResourceLimitQueryOptionsFactory() {
  const todoApi = useTodoApi();
  return ({ categoryId }: { categoryId: number | null }) =>
    queryOptions({
      queryKey: TODO_QUERY_KEYS.resourceLimit({ categoryId }),
      queryFn: async ({ signal }) => unwrap(await todoApi.getResourceLimit({ categoryId }, signal)),
      // 할 일 하나를 쓸 때마다 무효화하지 않는 대신 넣을 곳을 볼 때마다 서버 수로 다시 맞춘다
      staleTime: 0,
    });
}

/** 그날 할 일을 다 끝냈는지만 고른다. 하나를 끝낼 때마다 수가 바뀌어도 다시 그리지 않는다 */
export function selectIsDayComplete(summary: TodoSummary): boolean {
  return summary.isComplete;
}

interface TodoSummaryQueryInput {
  date: DateKey;
  userId: string | null;
  /** 상위 할 일을 이만큼만 고른다. 없으면 서버가 준 만큼이다 */
  limit?: number;
}

/** 홈 위젯(오늘·내일)용. 자정 직후 기기·서버 날짜가 어긋나면 foreground를 기다리지 않고 5s→10s→20s→40s로 다시 묻는다 */
export function useGetTodoSummaryQueryOptions({ date, userId, limit }: TodoSummaryQueryInput) {
  const todoApi = useTodoApi();

  // 복귀·자정 직후 재조회는 날짜 state가 바뀌기 전에 돌 수 있어, 요청 헤더와 같은 기기 시계·시간대로 묻는 순간 다시 잰다
  const isRequestable = () =>
    userId != null &&
    isTodoSummaryDateRequestable({
      date,
      todayKey: readLocalDateState().currentLocalDateKey,
    });

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.widgetSummaryByDate({ date, userId }),
    queryFn: async ({ signal }) => unwrap(await todoApi.getTodoSummary(date, signal)),
    enabled: isRequestable,
    staleTime: MINUTE_MS,
    // 간격 재조회는 enabled를 다시 보지 않아 자정이 지나도 이미 건 타이머가 옛 날짜로 묻는다. 간격 값으로도 끈다
    refetchInterval: (query) =>
      isRequestable() ? getTodoSummaryRefetchInterval(query.state, date) : false,
    select:
      limit == null
        ? undefined
        : (summary) => ({ ...summary, topTodos: take(summary.topTodos, limit) }),
    // 전 화면 위(AuthBootProvider)의 백그라운드 쿼리라 실패를 ErrorBoundary로 보내면 콜드 스타트 fallback이 뜬다. 실패하면 위젯만 갱신되지 않는다
    throwOnError: false,
  });
}

/** 시간대 안내를 띄울지 보려고 오늘부터 읽는 내 할 일. 기기 시간대가 바뀐 순간에만 켜서 부른다 */
export function useGetUpcomingTodosQueryOptions({ todayKey }: { todayKey: DateKey }) {
  const { todoApi, todoDeletionSession } = useTodoReadPorts();
  const endDate = addDaysToDateKey(todayKey, UPCOMING_TODO_WINDOW_DAYS);

  return queryOptions({
    queryKey: TODO_QUERY_KEYS.upcomingList({ startDate: todayKey, endDate }),
    queryFn: ({ signal }) =>
      todoDeletionSession.read(
        async () =>
          unwrap(
            await todoApi.getTodos({ startDate: todayKey, endDate, size: PAGE_SIZE.MAX }, signal),
          ),
        withoutDeletedTodos,
      ),
    // 바뀐 순간의 값을 한 번 본다. 실패하면 안내 없이 넘어가고 다시 묻지 않는다
    staleTime: 0,
    retry: false,
    // 전 화면 위(NotificationProvider)의 조회라 실패를 ErrorBoundary로 보내지 않는다
    throwOnError: false,
  });
}
