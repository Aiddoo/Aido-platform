import type { FriendTodo, FriendTodoListItem, Todo } from "@aido/api/contracts/todo/v1";
import { sumBy } from "es-toolkit";

import { toTodoRepeat } from "#api/modules/planning/todo-series/planning-todo-series-http.public";
import { toIsoString } from "#api/shared/domain/time/instant";

import type { FriendTodoListItemReadModel } from "../../../application/read-models/friend-todo-list-item.read-model.js";
import type {
  FriendTodoReadModel,
  TodoReadModel,
} from "../../../application/read-models/todo.read-model.js";

export function toFriendTodoResponse(todo: FriendTodoReadModel): FriendTodo {
  const items = todo.items.map((item) => ({
    id: item.id,
    title: item.title,
    completed: item.completed,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));
  return {
    id: todo.id,
    userId: todo.userId,
    title: todo.title,
    content: null, // deprecated: 하위 호환용
    sortOrder: todo.sortOrder,
    completed: todo.completed,
    completedAt: todo.completedAt,
    startDate: todo.startDate,
    endDate: todo.endDate,
    scheduledTime: todo.scheduledTime,
    scheduledLocalTime: todo.scheduledLocalTime,
    isAllDay: todo.isAllDay,
    visibility: todo.visibility,
    recurrenceGroupId: todo.seriesId,
    category: {
      id: todo.category.id,
      name: todo.category.name,
      color: todo.category.color,
      icon: todo.category.icon,
      sortOrder: todo.category.sortOrder,
    },
    items,
    itemStats: {
      total: items.length,
      completed: sumBy(items, (item) => Number(item.completed)),
    },
    commentCount: todo.commentCount,
    createdAt: todo.createdAt,
    updatedAt: todo.updatedAt,
  };
}

export function toFriendTodoListItemResponse(
  todo: FriendTodoListItemReadModel,
): FriendTodoListItem {
  const { state, availableAt } = todo.nudgeAvailability;
  return {
    ...toFriendTodoResponse(todo),
    nudgeAvailability: {
      state,
      availableAt: availableAt == null ? null : toIsoString(availableAt),
    },
  };
}

export function toTodoResponse(todo: TodoReadModel): Todo {
  return {
    ...toFriendTodoResponse(todo),
    priority: todo.priority,
    reminderMinutes: todo.reminderMinutes,
    repeat: todo.repeat == null ? null : toTodoRepeat(todo.repeat),
    occurrenceDate: todo.occurrenceDate,
  };
}
