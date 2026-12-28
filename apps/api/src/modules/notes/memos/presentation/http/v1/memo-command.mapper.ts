import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { TODO_SERIES_LIMIT_POLICY } from "#api/modules/planning/todos/planning-todos.public";

import type { ConvertMemoToTodoCommand } from "../../../application/use-cases/convert-memo-to-todo.use-case.js";
import type { ConvertMemoToTodosCommand } from "../../../application/use-cases/convert-memo-to-todos.use-case.js";
import type { ConvertMemoToTodoDto, ConvertMemoToTodosDto } from "./memo.dto.js";

export function toConvertedTodoDraft(dto: ConvertMemoToTodoDto): ConvertMemoToTodoCommand["todo"] {
  return {
    categoryId: TodoCategoryId.reconstitute(dto.categoryId),
    startDate: Temporal.PlainDate.from(dto.startDate),
    endDate: dto.endDate == null ? undefined : Temporal.PlainDate.from(dto.endDate),
    scheduledTime: dto.scheduledTime,
    isAllDay: dto.isAllDay,
    priority: dto.priority,
    reminderMinutes: dto.reminderMinutes,
    visibility: dto.visibility,
    items: dto.items,
  };
}

export function toConvertedTodoDrafts(
  dto: ConvertMemoToTodosDto,
): ConvertMemoToTodosCommand["todos"] {
  return dto.todos.map((todo) => ({
    title: todo.title,
    categoryId: TodoCategoryId.reconstitute(todo.categoryId),
    startDate: Temporal.PlainDate.from(todo.startDate),
    endDate: todo.endDate == null ? undefined : Temporal.PlainDate.from(todo.endDate),
    scheduledTime: todo.scheduledTime,
    isAllDay: todo.isAllDay,
    priority: todo.priority,
    reminderMinutes: todo.reminderMinutes,
    visibility: todo.visibility,
    items: todo.items,
    ...toConvertedRepeat(todo),
  }));
}

function toConvertedRepeat(
  todo: ConvertMemoToTodosDto["todos"][number],
): Pick<ConvertMemoToTodosCommand["todos"][number], "repeat" | "seriesLimit"> {
  if (todo.repeat != null) {
    return { repeat: todo.repeat, seriesLimit: TODO_SERIES_LIMIT_POLICY.STANDARD };
  }
  if (!todo.isRecurring || todo.recurrence == null) {
    return {};
  }
  return {
    repeat: {
      frequency: "WEEKLY",
      interval: 1,
      weekdays: todo.recurrence.daysOfWeek,
      end: { type: "UNTIL", date: todo.recurrence.endDate },
    },
    seriesLimit: TODO_SERIES_LIMIT_POLICY.LEGACY_RECURRING,
  };
}
