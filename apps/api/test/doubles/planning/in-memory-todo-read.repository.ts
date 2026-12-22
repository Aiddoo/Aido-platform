import type { Todo as TodoResponse } from "@aido/api/contracts/todo/v1";
import { uniq } from "es-toolkit";

import type { TodoCategoryId } from "#api/modules/planning/todo-categories/domain/todo-category-id.vo";
import type { TodoSeriesId } from "#api/modules/planning/todo-series/domain/todo-series-id.vo";
import { TodoSeries } from "#api/modules/planning/todo-series/domain/todo-series.aggregate";
import type {
  ListFriendTodosParams,
  ListTodosParams,
} from "#api/modules/planning/todos/application/ports/todo-read.repository.port";
import { TodoReadRepositoryPort } from "#api/modules/planning/todos/application/ports/todo-read.repository.port";
import type { TodaySummaryTodoReadModel } from "#api/modules/planning/todos/application/read-models/today-summary-todo.read-model";
import type {
  FriendTodoReadModel,
  TodoReadModel,
} from "#api/modules/planning/todos/application/read-models/todo.read-model";
import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { copyTodoRecord } from "#test/doubles/planning/in-memory-todo.repository";
import {
  createTodoReadModelFromRecord,
  type PlanningTodoRecord,
} from "#test/fixtures/planning/todo-response.fixture";

export class InMemoryTodoReadRepository extends TodoReadRepositoryPort {
  queryResults: TodoReadModel[] = [];
  dayStats = { total: 0, completed: 0 };
  topTodos: TodaySummaryTodoReadModel[] = [];
  // 기간·한도처럼 UseCase가 정해 넘기는 조회 조건을 확인한다
  readonly listQueries: ListTodosParams[] = [];
  readonly dayStatsQueries: { readonly userId: UserId; readonly day: Temporal.PlainDate }[] = [];
  readonly topTodosQueries: {
    readonly userId: UserId;
    readonly day: Temporal.PlainDate;
    readonly limit: number;
  }[] = [];
  readonly records: Map<number, PlanningTodoRecord>;
  readonly categories: Map<number, TodoResponse["category"]>;
  readonly seriesStore: Map<string, TodoSeries>;

  constructor(
    records: Map<number, PlanningTodoRecord>,
    categories: Map<number, TodoResponse["category"]>,
    seriesStore: Map<string, TodoSeries> = new Map(),
  ) {
    super();
    this.records = records;
    this.categories = categories;
    this.seriesStore = seriesStore;
  }
  async findByIdAndUserId(id: TodoId, userId: UserId): Promise<TodoReadModel | null> {
    const saved = this.records.get(id.value);
    if (saved === undefined || saved.userId !== userId.value) {
      return null;
    }
    const record = copyTodoRecord(saved);
    record.items.sort((left, right) => left.sortOrder - right.sortOrder);
    record.category = this.categories.get(record.categoryId) ?? null;
    return createTodoReadModelFromRecord(record);
  }
  async listOwnerIds(ids: readonly TodoId[]): Promise<string[]> {
    return uniq(ids.flatMap((id) => this.records.get(id.value)?.userId ?? []));
  }
  async listBySeriesId(userId: UserId, seriesId: TodoSeriesId): Promise<TodoReadModel[]> {
    const records = [...this.records.values()]
      .filter((record) => record.userId === userId.value && record.seriesId === seriesId.value)
      .sort((left, right) => left.sortOrder - right.sortOrder);
    const responses: TodoReadModel[] = [];
    for (const record of records) {
      const response = await this.findByIdAndUserId(TodoId.reconstitute(record.id), userId);
      if (response !== null) {
        responses.push(response);
      }
    }
    return responses;
  }
  async listInIdOrder(userId: UserId, ids: readonly TodoId[]): Promise<TodoReadModel[]> {
    const todos = await Promise.all(ids.map((id) => this.findByIdAndUserId(id, userId)));
    return todos.filter((todo) => todo !== null);
  }
  async listByUserId(params: ListTodosParams): Promise<TodoReadModel[]> {
    this.listQueries.push(params);
    return structuredClone(this.queryResults);
  }
  async listPublicTodosByUserId(_params: ListFriendTodosParams): Promise<FriendTodoReadModel[]> {
    return structuredClone(this.queryResults);
  }
  async countCategoryUsage(userId: UserId, categoryId: TodoCategoryId): Promise<number> {
    const activeSeries = [...this.seriesStore.values()].filter(
      (series) =>
        series.userId.equals(userId) && series.categoryId === categoryId.value && series.isActive(),
    ).length;
    return (
      activeSeries +
      [...this.records.values()].filter(
        (record) =>
          record.userId === userId.value &&
          record.categoryId === categoryId.value &&
          !record.completed &&
          record.seriesId === null,
      ).length
    );
  }
  async countCompletedByUser(userId: UserId, limit: number): Promise<number> {
    const completed = [...this.records.values()].filter(
      (record) => record.userId === userId.value && record.completed,
    ).length;
    return Math.min(completed, limit);
  }
  async existsByUserId(userId: UserId): Promise<boolean> {
    return [...this.records.values()].some((record) => record.userId === userId.value);
  }
  async existsCompletedByUserId(userId: UserId): Promise<boolean> {
    return [...this.records.values()].some(
      (record) => record.userId === userId.value && record.completed,
    );
  }
  async getTodayTodoStats(
    userId: UserId,
    today: Temporal.PlainDate,
  ): Promise<{ total: number; completed: number }> {
    this.dayStatsQueries.push({ userId, day: today });
    return { ...this.dayStats };
  }
  async listTodayTopTodos(
    userId: UserId,
    today: Temporal.PlainDate,
    limit: number,
  ): Promise<TodaySummaryTodoReadModel[]> {
    this.topTodosQueries.push({ userId, day: today, limit });
    return structuredClone(this.topTodos);
  }
}
