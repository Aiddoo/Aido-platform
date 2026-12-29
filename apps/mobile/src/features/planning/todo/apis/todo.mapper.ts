import {
  type DailyCompletionSummary as DailyCompletionSummaryDto,
  type DailyCompletionsRangeResponse,
} from '@aido/api/contracts/daily-completion/v1';
import {
  type CreateTodoBatchInput,
  type CreateTodoInput,
  type TodoOverviewResponse,
  type TodoResourceLimitsResponse,
  type TodoSummaryResponse,
  type UpdateTodoInput,
} from '@aido/api/contracts/todo/v1';
import { dateKeySchema } from '@src/shared/date/date-key';
import { toNullableInstant } from '@src/shared/date/instant';
import { nudgeAvailabilitySchema } from '@src/shared/domains/nudge-availability.model';
import { pick } from 'es-toolkit';

import type { DailyCompletionSummary } from '../domains/daily-completion.model';
import type { DailyCompletionsResult } from '../domains/daily-completions.model';
import type { FriendTodoListResult } from '../domains/friend-todo.model';
import type { TodoDetails } from '../domains/todo-details.model';
import type { TodoListResult } from '../domains/todo-list.model';
import type { TodoOverview } from '../domains/todo-overview.model';
import type { TodoResourceLimits } from '../domains/todo-resource-limits.model';
import { TodoSchedulePolicy } from '../domains/todo-schedule.model';
import type { TodoSearchPage } from '../domains/todo-search.model';
import type { TodoSummary } from '../domains/todo-summary.model';
import { type Todo, type TodoFieldChanges, TodoPolicy } from '../domains/todo.model';
import type { TodoComposerFormValues, TodoFormValues } from '../schemas/todo-form.schema';
import type { TodoBatch } from '../schemas/todo-request.schema';
import type {
  FriendTodoListEnvelope,
  SearchTodosEnvelope,
  TodoDetailsEnvelope,
  TodoListEnvelope,
  TodoResponse,
} from '../schemas/todo-response.schema';
import type { TodoSeriesEditOptions } from '../schemas/todo-series-request.schema';
import { toSubTodo } from './sub-todo.mapper';
import { toRepeat, toRepeatDto } from './todo-repeat.mapper';

export function toTodo(dto: TodoResponse): Todo {
  return {
    id: dto.id,
    title: dto.title,
    startDate: dateKeySchema.parse(dto.startDate),
    endDate: dto.endDate == null ? null : dateKeySchema.parse(dto.endDate),
    // 친구 할 일에는 키가 없다
    occurrenceDate: dto.occurrenceDate == null ? null : dateKeySchema.parse(dto.occurrenceDate),
    category: pick(dto.category, ['id', 'name', 'color', 'icon']),
    completed: dto.completed,
    localTime: dto.scheduledLocalTime,
    scheduledAt: toNullableInstant(dto.scheduledTime),
    isAllDay: dto.isAllDay,
    // 친구 할 일에는 두 키가 없다
    priority: dto.priority ?? 'NONE',
    reminderMinutes: dto.reminderMinutes ?? null,
    visibility: dto.visibility,
    recurrenceGroupId: dto.recurrenceGroupId,
    // 친구 할 일에는 키가 없다
    repeat: dto.repeat == null ? null : toRepeat(dto.repeat),
    subTodos: dto.items.map(toSubTodo),
    commentCount: dto.commentCount,
  };
}

function toDailyCompletionSummary(dto: DailyCompletionSummaryDto): DailyCompletionSummary {
  return {
    date: dateKeySchema.parse(dto.date),
    totalTodos: dto.totalTodos,
    completedTodos: dto.completedTodos,
    isComplete: dto.isComplete,
    completionRate: dto.completionRate,
    categoryBreakdown: dto.categoryBreakdown.map(
      ({ categoryId, color, totalTodos, completedTodos }) => ({
        categoryId,
        color,
        totalTodos,
        completedTodos,
      }),
    ),
  };
}

export function toDailyCompletionsResult(
  dto: DailyCompletionsRangeResponse,
): DailyCompletionsResult {
  return {
    completions: dto.completions.map(toDailyCompletionSummary),
    totalCompleteDays: dto.totalCompleteDays,
    dateRange: {
      startDate: dateKeySchema.parse(dto.dateRange.startDate),
      endDate: dateKeySchema.parse(dto.dateRange.endDate),
    },
  };
}

export function toTodoOverview(dto: TodoOverviewResponse): TodoOverview {
  return {
    hasTodo: dto.hasTodo,
    hasCompletedTodo: dto.hasCompletedTodo,
    hasActiveRepeat: dto.hasActiveRepeat,
  };
}

export function toTodoResourceLimits(dto: TodoResourceLimitsResponse): TodoResourceLimits {
  return {
    maxPerCategory: dto.maxPerCategory,
    roomLeftByCategoryId: Object.fromEntries(
      dto.categories.map(({ categoryId, remainingCount }) => [categoryId, remainingCount]),
    ),
  };
}

export function toTodoSummary(dto: TodoSummaryResponse): TodoSummary {
  return {
    date: dateKeySchema.parse(dto.date),
    totalTodos: dto.totalTodos,
    completedTodos: dto.completedTodos,
    completionRate: dto.completionRate,
    isComplete: dto.isComplete,
    currentStreak: dto.currentStreak,
    topTodos: dto.topTodos.map((todo) => ({
      id: todo.id,
      title: todo.title,
      completed: todo.completed,
      categoryColor: todo.categoryColor,
      scheduledLocalTime: todo.scheduledLocalTime,
    })),
  };
}

export function toTodoDetails(dto: TodoDetailsEnvelope): TodoDetails {
  return {
    todo: toTodo(dto.todo),
    owner: {
      id: dto.owner.id,
      name: dto.owner.name,
      profileImage: dto.owner.profileImage,
    },
    permissions: {
      canEdit: dto.permissions.canEdit,
      canComment: dto.permissions.canComment,
      canThank: dto.permissions.canThank,
    },
    nudgeAvailability:
      dto.todo.nudgeAvailability == null
        ? null
        : nudgeAvailabilitySchema.parse(dto.todo.nudgeAvailability),
    metrics: {
      viewCount: dto.metrics.viewCount,
      commentCount: dto.metrics.commentCount,
    },
  };
}

/** 친구 응답에는 규칙(`repeat`)과 회차 날짜가 없고 콕 상태가 있다 */
export function toFriendTodoListResult(dto: FriendTodoListEnvelope): FriendTodoListResult {
  return {
    todos: dto.items.map((item) => ({
      ...toTodo(item),
      nudgeAvailability: nudgeAvailabilitySchema.parse(item.nudgeAvailability),
    })),
    hasNext: dto.pagination.hasNext,
    nextCursor: dto.pagination.nextCursor,
  };
}

export function toTodoSearchPage(dto: SearchTodosEnvelope): TodoSearchPage {
  return { items: dto.items.map(toTodo), nextCursor: dto.pagination.nextCursor };
}

export function toTodoListResult(dto: TodoListEnvelope): TodoListResult {
  return {
    todos: dto.items.map(toTodo),
    hasNext: dto.pagination.hasNext,
    nextCursor: dto.pagination.nextCursor,
  };
}

/** 작성 시트와 반복 작성이 모두 이 모양으로 보낸다. 하위 할 일은 작성 시트만 함께 보낸다 */
export function toCreateTodoRequest(
  values: TodoFormValues,
  subTodoTitles: readonly string[] = [],
): CreateTodoInput {
  const scheduledTime = TodoSchedulePolicy.findScheduledTime(values);
  return {
    title: values.title,
    categoryId: values.categoryId,
    startDate: values.startDate,
    ...(values.endDate != null && { endDate: values.endDate }),
    ...(scheduledTime != null && { scheduledTime }),
    isAllDay: values.isAllDay,
    priority: values.priority,
    reminderMinutes: values.reminderMinutes,
    visibility: values.visibility,
    ...(subTodoTitles.length > 0 && { items: subTodoTitles.map((title) => ({ title })) }),
    ...(values.repeat != null && { repeat: toRepeatDto(values.repeat) }),
  };
}

/** 한 줄은 할 일 하나를 만드는 요청과 같다 */
export function toCreateTodoBatchRequest({ requestId, todos }: TodoBatch): CreateTodoBatchInput {
  return {
    requestId,
    todos: todos.map(({ values, subTodoTitles }) => toCreateTodoRequest(values, subTodoTitles)),
  };
}

/** 수정 폼의 처음 값. 시각은 서버 벽시계를, 칸을 비워 둔 옛 시간 행은 시간대로 읽은 시각을 쓴다 */
export function toTodoFormValues(todo: Todo, timezone: string): TodoComposerFormValues {
  return {
    title: todo.title,
    categoryId: todo.category.id,
    startDate: todo.startDate,
    endDate: todo.endDate,
    scheduledTime: TodoPolicy.findLocalTime(todo, timezone),
    isAllDay: todo.isAllDay,
    priority: todo.priority,
    reminderMinutes: todo.reminderMinutes,
    visibility: todo.visibility,
    repeat: todo.repeat,
  };
}

export function toUpdateTodoRequest(
  fields: TodoFieldChanges,
  { scope, repeat, checklist }: TodoSeriesEditOptions,
): UpdateTodoInput {
  return {
    ...fields,
    ...(scope != null && { scope }),
    // oxlint-disable-next-line aido/no-strict-nullish -- 생략은 규칙 유지, null은 이 회차 뒤로 끝내기다
    ...(repeat !== undefined && { repeat: repeat == null ? null : toRepeatDto(repeat) }),
    ...(checklist != null && { checklist: checklist.map(({ title }) => ({ title })) }),
  };
}
