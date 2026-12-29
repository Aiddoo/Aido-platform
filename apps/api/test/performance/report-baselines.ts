import { and, count, eq, gte, isNotNull, lt } from "drizzle-orm";
import { sumBy } from "es-toolkit";

import type {
  AggregateParams,
  AggregationInputs,
} from "#api/modules/ai-assistance/ai-reports/domain/ai-reports.constants";
import { todoCategoriesOf } from "#api/modules/planning/todo-categories/planning-todo-categories-persistence.public";
import { todosStartingBetween } from "#api/modules/planning/todos/planning-todos-persistence.public";
import { requireRecord } from "#api/platform/database/database-error.util";
import { todo, todoCategory } from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate, instantToDate } from "#api/shared/domain/time/instant";
import { plainDateFromDate, plainDateToDate } from "#api/shared/domain/time/plain-date";
import { localDateIn } from "#api/shared/domain/time/timezone-name";
import type { TestDatabaseClient } from "#test/setup/database-context";

// 같은 날짜 계약의 8조회 기준이다. 과거 날짜 버그나 서로 다른 ORM 버전의 성능을 비교하지 않는다.
export async function readParallelCounts(client: TestDatabaseClient, params: AggregateParams) {
  const { userId, startDate, endDate, prevStartDate, prevEndDate } = params;
  const day = (value: Date) =>
    instantFromDate(value).toZonedDateTimeISO(params.timezone).toPlainDate();
  const inRange = (from: Date, to: Date) =>
    and(eq(todo.userId, userId), gte(todo.startDate, day(from)), lt(todo.startDate, day(to)));
  const [
    dailyTotalGroups,
    dailyCompletedGroups,
    prevTotalCount,
    prevCompletedCount,
    catTotalGroups,
    catCompletedGroups,
    categories,
    completedTodos,
  ] = await Promise.all([
    client
      .select({ startDate: todo.startDate, _count: { id: count() } })
      .from(todo)
      .where(inRange(startDate, endDate))
      .groupBy(todo.startDate),
    client
      .select({ startDate: todo.startDate, _count: { id: count() } })
      .from(todo)
      .where(and(inRange(startDate, endDate), eq(todo.completed, true)))
      .groupBy(todo.startDate),
    client
      .select({ count: count() })
      .from(todo)
      .where(inRange(prevStartDate, prevEndDate))
      .then((rows) => requireRecord(rows[0]).count),
    client
      .select({ count: count() })
      .from(todo)
      .where(and(inRange(prevStartDate, prevEndDate), eq(todo.completed, true)))
      .then((rows) => requireRecord(rows[0]).count),
    client
      .select({ categoryId: todo.categoryId, _count: { id: count() } })
      .from(todo)
      .where(inRange(startDate, endDate))
      .groupBy(todo.categoryId),
    client
      .select({ categoryId: todo.categoryId, _count: { id: count() } })
      .from(todo)
      .where(and(inRange(startDate, endDate), eq(todo.completed, true)))
      .groupBy(todo.categoryId),
    client
      .select({
        id: todoCategory.id,
        name: todoCategory.name,
        color: todoCategory.color,
        icon: todoCategory.icon,
      })
      .from(todoCategory)
      .where(eq(todoCategory.userId, userId)),
    client
      .select({ startDate: todo.startDate, completedAt: todo.completedAt })
      .from(todo)
      .where(
        and(inRange(startDate, endDate), eq(todo.completed, true), isNotNull(todo.completedAt)),
      ),
  ]);
  // 비교 대상은 기존 어댑터가 반환하던 UTC 자정 Date와 완료 순간을 그대로 만든다.
  const toDateGroup = (group: { startDate: Temporal.PlainDate; _count: { id: number } }) => ({
    ...group,
    startDate: plainDateToDate(group.startDate),
  });
  return {
    dailyTotalGroups: dailyTotalGroups.map(toDateGroup),
    dailyCompletedGroups: dailyCompletedGroups.map(toDateGroup),
    prevTotalCount,
    prevCompletedCount,
    catTotalGroups,
    catCompletedGroups,
    categories,
    completedTodos: completedTodos.map((row) => ({
      startDate: plainDateToDate(row.startDate),
      completedAt: row.completedAt == null ? null : instantToDate(row.completedAt),
    })),
  };
}

// 직전 버전은 한 연결씩 순차 조회하고 완료한 행마다 UTC 자정과 완료 순간을 Date로 바꿨다.
export async function readSequentialCounts(client: TestDatabaseClient, params: AggregateParams) {
  const { startDate, endDate, prevStartDate, prevEndDate, timezone } = params;
  const userId = UserId.reconstitute(params.userId);
  const day = (value: Date) => localDateIn(instantFromDate(value), timezone);
  const current = todosStartingBetween(userId, day(startDate), day(endDate));
  const previous = todosStartingBetween(userId, day(prevStartDate), day(prevEndDate));
  const daily = await client
    .select({ startDate: current.startDate, completed: current.completed, count: count() })
    .from(current)
    .groupBy(current.startDate, current.completed);
  const previousCounts = await client
    .select({ completed: previous.completed, count: count() })
    .from(previous)
    .groupBy(previous.completed);
  const byCategory = await client
    .select({ categoryId: current.categoryId, completed: current.completed, count: count() })
    .from(current)
    .groupBy(current.categoryId, current.completed);
  const categories = await client.select().from(todoCategoriesOf(userId));
  const completed = await client
    .select({ startDate: current.startDate, completedAt: current.completedAt })
    .from(current)
    .where(and(eq(current.completed, true), isNotNull(current.completedAt)));

  const dates = Map.groupBy(daily, (row) => row.startDate.toString());
  const categoryGroups = Map.groupBy(byCategory, (row) => row.categoryId);
  const total = (rows: { count: number }[]) => sumBy(rows, (row) => row.count);
  return {
    dailyTotalGroups: Array.from(dates, ([date, rows]) => ({
      startDate: plainDateToDate(Temporal.PlainDate.from(date)),
      _count: { id: total(rows) },
    })),
    dailyCompletedGroups: daily
      .filter((row) => row.completed)
      .map((row) => ({
        startDate: plainDateToDate(row.startDate),
        _count: { id: row.count },
      })),
    prevTotalCount: total(previousCounts),
    prevCompletedCount: previousCounts.find((row) => row.completed)?.count ?? 0,
    catTotalGroups: Array.from(categoryGroups, ([categoryId, rows]) => ({
      categoryId,
      _count: { id: total(rows) },
    })),
    catCompletedGroups: byCategory
      .filter((row) => row.completed)
      .map((row) => ({
        categoryId: row.categoryId,
        _count: { id: row.count },
      })),
    categories,
    completedTodos: completed.map((row) => ({
      startDate: plainDateToDate(row.startDate),
      completedAt: row.completedAt == null ? null : instantToDate(row.completedAt),
    })),
  };
}

// 조회 시간 비교에는 기존의 건별 사용자 시각 환산 비용을 더하지 않는다.
export function toBaselineInputs(
  rows: Awaited<ReturnType<typeof readParallelCounts>>,
  timezone: string,
): AggregationInputs {
  const completedByDate = new Map(
    rows.dailyCompletedGroups.map((row) => [row.startDate.getTime(), row._count.id]),
  );
  const completedByCategory = new Map(
    rows.catCompletedGroups.map((row) => [row.categoryId, row._count.id]),
  );
  const hours = new Map<number, number>();
  for (const { completedAt } of rows.completedTodos) {
    if (completedAt != null) {
      const { hour } = instantFromDate(completedAt).toZonedDateTimeISO(timezone);
      hours.set(hour, (hours.get(hour) ?? 0) + 1);
    }
  }
  return {
    dailyCounts: rows.dailyTotalGroups.map((row) => ({
      date: plainDateFromDate(row.startDate),
      total: row._count.id,
      completed: completedByDate.get(row.startDate.getTime()) ?? 0,
    })),
    previousTotal: rows.prevTotalCount,
    previousCompleted: rows.prevCompletedCount,
    categoryCounts: rows.catTotalGroups.map((row) => ({
      categoryId: row.categoryId,
      total: row._count.id,
      completed: completedByCategory.get(row.categoryId) ?? 0,
    })),
    categories: rows.categories,
    completionHours: Array.from(hours, ([hour, count]) => ({ hour, count })),
  };
}
