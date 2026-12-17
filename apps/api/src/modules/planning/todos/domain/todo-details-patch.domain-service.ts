import type { TodoPriority, TodoVisibility } from "@aido/api/vocabulary";
import { isUndefined, omitBy, pick } from "es-toolkit";

import type { TodoReminderMinutes } from "../../shared/domain/todo-reminder-minutes.vo.js";
import { TodoTitle } from "../../shared/domain/todo-title.vo.js";
import type { TodoCategoryId } from "../../todo-categories/domain/todo-category-id.vo.js";
import type { TodoSeriesId } from "../../todo-series/domain/todo-series-id.vo.js";
import type { TodoSchedule, TodoSchedulePatch } from "./todo-schedule.vo.js";

export interface TodoDetailsPatch {
  readonly title?: string;
  readonly categoryId?: TodoCategoryId;
  readonly startDate?: Temporal.PlainDate;
  readonly endDate?: Temporal.PlainDate | null;
  readonly scheduledLocalTime?: string | null;
  readonly isAllDay?: boolean;
  readonly priority?: TodoPriority;
  readonly reminderMinutes?: number[] | null;
  readonly visibility?: TodoVisibility;
  readonly completed?: boolean;
}

export interface TodoDetails {
  title: TodoTitle;
  categoryId: TodoCategoryId;
  schedule: TodoSchedule;
  priority: TodoPriority;
  reminders: TodoReminderMinutes;
  visibility: TodoVisibility;
}

// 제목·일정을 모두 검증한 새 값이다. 보내지 않은 칸은 지금 값 그대로다
export function patchTodoDetails(
  current: TodoDetails,
  patch: TodoDetailsPatch,
  timezone: string,
): TodoDetails {
  const schedulePatch = toSchedulePatch(patch);
  return {
    title: patch.title == null ? current.title : TodoTitle.create(patch.title),
    categoryId: patch.categoryId ?? current.categoryId,
    schedule:
      Object.keys(schedulePatch).length > 0
        ? current.schedule.patch(schedulePatch, timezone)
        : current.schedule,
    priority: patch.priority ?? current.priority,
    reminders: current.reminders.patch(patch.reminderMinutes),
    visibility: patch.visibility ?? current.visibility,
  };
}

export function isSameTodoDetails(left: TodoDetails, right: TodoDetails): boolean {
  return (
    left.title.equals(right.title) &&
    left.categoryId.equals(right.categoryId) &&
    left.schedule.equals(right.schedule) &&
    left.priority === right.priority &&
    left.reminders.equals(right.reminders) &&
    left.visibility === right.visibility
  );
}

// null은 지우기라 남기고 보내지 않은 칸(undefined)만 뺀다
function toSchedulePatch(patch: TodoDetailsPatch): TodoSchedulePatch {
  return omitBy(
    pick(patch, ["startDate", "endDate", "scheduledLocalTime", "isAllDay"]),
    isUndefined,
  );
}

export function isSameInstant(
  left: Temporal.Instant | null,
  right: Temporal.Instant | null,
): boolean {
  return left == null || right == null ? left === right : left.equals(right);
}

export interface SeriesAttachment {
  readonly seriesId: TodoSeriesId;
  readonly occurrenceDate: Temporal.PlainDate;
  readonly schedule: TodoSchedule;
  readonly now: Temporal.Instant;
}
