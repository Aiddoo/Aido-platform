import { dailyCompletionsRangeResponseSchema } from '@aido/api/contracts/daily-completion/v1';
import {
  deleteTodoResponseSchema,
  type GetTodosQuery,
  type SearchTodosQuery,
  todoOverviewResponseSchema,
  todoResourceLimitsQuerySchema,
  todoResourceLimitsResponseSchema,
  todoSummaryResponseSchema,
  updateTodoSchedulesResponseSchema,
} from '@aido/api/contracts/todo/v1';
import type { TodoSummarySort } from '@aido/api/vocabulary';
import type { ApiError } from '@src/core/errors/api-error';
import type { Result } from '@src/core/errors/result';
import type { HttpClient } from '@src/core/ports/http-client';
import { parseApiResponse } from '@src/shared/errors/parse-api-response';
import { noop } from 'es-toolkit';

import type { DailyCompletionsResult } from '../domains/daily-completions.model';
import type { FriendTodoListResult } from '../domains/friend-todo.model';
import type { TodoDetails } from '../domains/todo-details.model';
import type { TodoListResult } from '../domains/todo-list.model';
import type { TodoOverview } from '../domains/todo-overview.model';
import {
  affectsFollowingOccurrences,
  type TodoEditScope,
  type TodoUpdateScope,
} from '../domains/todo-repeat.model';
import type { TodoResourceLimits } from '../domains/todo-resource-limits.model';
import type { TodoScheduleMoveResult } from '../domains/todo-schedule.model';
import type { TodoSearch, TodoSearchPage } from '../domains/todo-search.model';
import type { TodoSeries } from '../domains/todo-series.model';
import type { TodoSummary } from '../domains/todo-summary.model';
import type { Todo, TodoFieldChanges } from '../domains/todo.model';
import type { TodoFormValues } from '../schemas/todo-form.schema';
import type {
  TodoBatch,
  TodoCategoryMove,
  TodoCompletionChange,
  TodoReorder,
  TodoScheduleChange,
  TodoSchedulesChange,
} from '../schemas/todo-request.schema';
import {
  createRepeatingTodoEnvelopeSchema,
  createTodoBatchEnvelopeSchema,
  createTodoEnvelopeSchema,
  friendTodoListEnvelopeSchema,
  reorderTodoEnvelopeSchema,
  searchTodosEnvelopeSchema,
  todoDetailsEnvelopeSchema,
  todoListEnvelopeSchema,
  updateTodoEnvelopeSchema,
} from '../schemas/todo-response.schema';
import type { TodoSeriesEditOptions } from '../schemas/todo-series-request.schema';
import {
  toFollowingCategoryRequest,
  toFollowingScheduleRequest,
  toTodoSeries,
} from './todo-series.mapper';
import {
  toCreateTodoBatchRequest,
  toCreateTodoRequest,
  toDailyCompletionsResult,
  toFriendTodoListResult,
  toTodo,
  toTodoDetails,
  toTodoListResult,
  toTodoOverview,
  toTodoResourceLimits,
  toTodoSearchPage,
  toTodoSummary,
  toUpdateTodoRequest,
} from './todo.mapper';

export class TodoApi {
  readonly #httpClient: HttpClient;

  constructor(httpClient: HttpClient) {
    this.#httpClient = httpClient;
  }

  getTodos = async (
    params: GetTodosQuery,
    signal?: AbortSignal,
  ): Promise<Result<TodoListResult, ApiError>> => {
    const result = await this.#httpClient.get('v1/todos', {
      signal,
      params: {
        cursor: params.cursor,
        size: params.size,
        completed: params.completed,
        categoryId: params.categoryId,
        startDate: params.startDate,
        endDate: params.endDate,
      },
    });

    return parseApiResponse(
      result,
      todoListEnvelopeSchema,
      toTodoListResult,
      '[TodoApi] Invalid getTodos response',
    );
  };

  searchTodos = async (
    { term, sort, cursor }: TodoSearch & Pick<SearchTodosQuery, 'cursor'>,
    signal?: AbortSignal,
  ): Promise<Result<TodoSearchPage, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.get('v1/todos/search', { signal, params: { q: term, sort, cursor } }),
      searchTodosEnvelopeSchema,
      toTodoSearchPage,
      '[TodoApi] Invalid searchTodos response',
    );

  getTodoOverview = async (signal?: AbortSignal): Promise<Result<TodoOverview, ApiError>> => {
    const result = await this.#httpClient.get('v1/todos/overview', { signal });

    return parseApiResponse(
      result,
      todoOverviewResponseSchema,
      toTodoOverview,
      '[TodoApi] Invalid getTodoOverview response',
    );
  };

  getResourceLimits = async (
    categoryIds: readonly number[],
    signal?: AbortSignal,
  ): Promise<Result<TodoResourceLimits, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.get('v1/todos/resource-limits', {
        signal,
        params: todoResourceLimitsQuerySchema.encode({
          categoryIds: categoryIds.length === 0 ? undefined : [...categoryIds],
        }),
      }),
      todoResourceLimitsResponseSchema,
      toTodoResourceLimits,
      '[TodoApi] Invalid getResourceLimits response',
    );

  getFriendTodos = async (
    friendUserId: string,
    params: GetTodosQuery,
    signal?: AbortSignal,
  ): Promise<Result<FriendTodoListResult, ApiError>> => {
    const result = await this.#httpClient.get(`v1/todos/friends/${friendUserId}`, {
      signal,
      params: {
        cursor: params.cursor,
        size: params.size,
        startDate: params.startDate,
        endDate: params.endDate,
      },
    });

    return parseApiResponse(
      result,
      friendTodoListEnvelopeSchema,
      toFriendTodoListResult,
      '[TodoApi] Invalid getFriendTodos response',
    );
  };

  toggleTodoComplete = async (
    todoId: number,
    body: TodoCompletionChange,
  ): Promise<Result<Todo, ApiError>> => {
    const result = await this.#httpClient.patch(`v1/todos/${todoId}/complete`, body);

    return parseApiResponse(
      result,
      updateTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid toggleTodoComplete response',
    );
  };

  createTodo = async (
    values: TodoFormValues,
    subTodoTitles: readonly string[] = [],
  ): Promise<Result<Todo, ApiError>> => {
    const result = await this.#httpClient.post(
      'v1/todos',
      toCreateTodoRequest(values, subTodoTitles),
    );

    return parseApiResponse(
      result,
      createTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid createTodo response',
    );
  };

  /** 보낸 순서대로 돌려준다. 반복 할 일은 첫 회차다 */
  createTodoBatch = async (batch: TodoBatch): Promise<Result<Todo[], ApiError>> =>
    parseApiResponse(
      await this.#httpClient.post('v1/todos/batch', toCreateTodoBatchRequest(batch)),
      createTodoBatchEnvelopeSchema,
      ({ todos }) => todos.map(toTodo),
      '[TodoApi] Invalid createTodoBatch response',
    );

  updateTodo = async (
    todoId: number,
    fields: TodoFieldChanges,
    options: TodoSeriesEditOptions = {},
  ): Promise<Result<Todo, ApiError>> => {
    const result = await this.#httpClient.patch(
      `v1/todos/${todoId}`,
      toUpdateTodoRequest(fields, options),
    );

    return parseApiResponse(
      result,
      updateTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid updateTodo response',
    );
  };

  updateTodoSchedule = async (
    todoId: number,
    input: TodoScheduleChange,
    scope?: TodoUpdateScope,
  ): Promise<Result<Todo, ApiError>> => {
    const result = affectsFollowingOccurrences(scope)
      ? await this.#httpClient.patch(`v1/todos/${todoId}`, toFollowingScheduleRequest(input))
      : await this.#httpClient.patch(`v1/todos/${todoId}/schedule`, input);

    return parseApiResponse(
      result,
      updateTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid updateTodoSchedule response',
    );
  };

  /** 모두 한 번에 옮긴다. 일부만 옮겨졌으면 못 옮긴 할 일과 까닭을 함께 준다 */
  updateTodoSchedules = async (
    input: TodoSchedulesChange,
  ): Promise<Result<TodoScheduleMoveResult, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.patch('v1/todos/schedules', input),
      updateTodoSchedulesResponseSchema,
      ({ movedTodoIds, skipped }) => ({ movedTodoIds, skipped }),
      '[TodoApi] Invalid updateTodoSchedules response',
    );

  deleteTodo = async (todoId: number, scope?: TodoEditScope): Promise<Result<void, ApiError>> => {
    const result =
      scope == null
        ? await this.#httpClient.delete(`v1/todos/${todoId}`)
        : await this.#httpClient.delete(`v1/todos/${todoId}`, { params: { scope } });

    return parseApiResponse(
      result,
      deleteTodoResponseSchema,
      noop,
      '[TodoApi] Invalid deleteTodo response',
    );
  };

  getDailyCompletions = async (
    startDate: string,
    endDate: string,
    signal?: AbortSignal,
  ): Promise<Result<DailyCompletionsResult, ApiError>> => {
    const result = await this.#httpClient.get('v1/daily-completions', {
      signal,
      params: { startDate, endDate },
    });

    return parseApiResponse(
      result,
      dailyCompletionsRangeResponseSchema,
      toDailyCompletionsResult,
      '[TodoApi] Invalid getDailyCompletions response',
    );
  };

  /** 친구가 공개(PUBLIC)한 할 일만 센다 */
  getFriendDailyCompletions = async (
    friendUserId: string,
    startDate: string,
    endDate: string,
    signal?: AbortSignal,
  ): Promise<Result<DailyCompletionsResult, ApiError>> => {
    const result = await this.#httpClient.get(`v1/daily-completions/friends/${friendUserId}`, {
      signal,
      params: { startDate, endDate },
    });

    return parseApiResponse(
      result,
      dailyCompletionsRangeResponseSchema,
      toDailyCompletionsResult,
      '[TodoApi] Invalid getFriendDailyCompletions response',
    );
  };

  /** 서버는 사용자 시간대(X-Timezone) 기준 오늘·내일만 받는다(그 밖은 SYS_0002) */
  getTodoSummary = async (
    date: string,
    signal?: AbortSignal,
  ): Promise<Result<TodoSummary, ApiError>> => {
    // 위젯은 앞의 몇 개만 보여 다음에 할 일이 먼저 와야 한다
    const sort: TodoSummarySort = 'SCHEDULED_TIME';
    const result = await this.#httpClient.get('v1/todos/summary', {
      signal,
      params: { date, sort },
    });

    return parseApiResponse(
      result,
      todoSummaryResponseSchema,
      toTodoSummary,
      '[TodoApi] Invalid getTodoSummary response',
    );
  };

  createRepeatingTodo = async (
    values: TodoFormValues,
    subTodoTitles: readonly string[] = [],
  ): Promise<Result<{ todo: Todo; series: TodoSeries }, ApiError>> => {
    const result = await this.#httpClient.post(
      'v1/todos',
      toCreateTodoRequest(values, subTodoTitles),
    );

    return parseApiResponse(
      result,
      createRepeatingTodoEnvelopeSchema,
      ({ todo, series }) => ({ todo: toTodo(todo), series: toTodoSeries(series) }),
      '[TodoApi] Invalid createRepeatingTodo response',
    );
  };

  /** 이 회차 뒤로 반복을 끝낸다. 이미 끝났으면 서버가 TODO_0846으로 알린다 */
  stopTodoSeries = async (todoId: number): Promise<Result<Todo, ApiError>> => {
    const result = await this.#httpClient.patch(
      `v1/todos/${todoId}`,
      toUpdateTodoRequest({}, { repeat: null }),
    );

    return parseApiResponse(
      result,
      updateTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid stopTodoSeries response',
    );
  };

  reorderTodo = async (todoId: number, input: TodoReorder): Promise<Result<Todo, ApiError>> => {
    const result = await this.#httpClient.patch(`v1/todos/${todoId}/reorder`, input);

    return parseApiResponse(
      result,
      reorderTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid reorderTodo response',
    );
  };

  getTodoDetails = async (
    todoId: number,
    signal?: AbortSignal,
  ): Promise<Result<TodoDetails, ApiError>> => {
    const result = await this.#httpClient.get(`v1/todos/${todoId}/details`, { signal });

    return parseApiResponse(
      result,
      todoDetailsEnvelopeSchema,
      toTodoDetails,
      '[TodoApi] Invalid getTodoDetails response',
    );
  };

  changeTodoCategory = async (
    todoId: number,
    input: TodoCategoryMove,
    scope?: TodoUpdateScope,
  ): Promise<Result<Todo, ApiError>> => {
    const result = affectsFollowingOccurrences(scope)
      ? await this.#httpClient.patch(`v1/todos/${todoId}`, toFollowingCategoryRequest(input))
      : await this.#httpClient.patch(`v1/todos/${todoId}/category`, input);

    return parseApiResponse(
      result,
      updateTodoEnvelopeSchema,
      (data) => toTodo(data.todo),
      '[TodoApi] Invalid changeTodoCategory response',
    );
  };
}
