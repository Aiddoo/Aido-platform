import { requireRecord } from "#api/platform/database/database-error.util";
import { toIsoString } from "#api/shared/domain/time/instant";

import { restoreRepeatRule } from "../../../todo-series/domain/repeat-rule-restoration.domain-service.js";
import type {
  FriendTodoReadModel,
  TodoReadModel,
} from "../../application/read-models/todo.read-model.js";
import type { TodoWithCategory, TodoWithSeries } from "./todo-row.mapper.js";

export function toFriendTodoReadModel(row: TodoWithCategory): FriendTodoReadModel {
  const category = requireRecord(row.category);
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    sortOrder: row.sortOrder,
    completed: row.completed,
    completedAt: row.completedAt == null ? null : toIsoString(row.completedAt),
    startDate: row.startDate.toString(),
    endDate: row.endDate?.toString() ?? null,
    scheduledTime: row.scheduledTime == null ? null : toIsoString(row.scheduledTime),
    scheduledLocalTime: row.scheduledLocalTime,
    isAllDay: row.isAllDay,
    visibility: row.visibility,
    seriesId: row.seriesId,
    category: {
      id: category.id,
      name: category.name,
      color: category.color,
      icon: category.icon,
      sortOrder: category.sortOrder,
    },
    items: row.items.map((item) => ({
      id: item.id,
      title: item.title,
      completed: item.completed,
      sortOrder: item.sortOrder,
      createdAt: toIsoString(item.createdAt),
      updatedAt: toIsoString(item.updatedAt),
    })),
    commentCount: row.commentCount,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

export function toTodoReadModel(row: TodoWithSeries): TodoReadModel {
  return {
    ...toFriendTodoReadModel(row),
    priority: row.priority,
    reminderMinutes: row.reminderMinutes,
    repeat: row.series == null ? null : restoreRepeatRule(row.series).toSpec(),
    occurrenceDate: row.occurrenceDate?.toString() ?? null,
  };
}
