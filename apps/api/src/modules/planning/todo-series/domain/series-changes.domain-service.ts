import type { TodoPriority, TodoVisibility } from "@aido/api/vocabulary";
import { isEqual } from "es-toolkit";

import type { ChecklistTemplateItem } from "../../shared/domain/checklist-template.vo.js";
import type { TodoReminderMinutes } from "../../shared/domain/todo-reminder-minutes.vo.js";
import { TodoTitle } from "../../shared/domain/todo-title.vo.js";
import type { RepeatRule } from "./repeat-rule.vo.js";

export interface TodoSeriesChanges {
  readonly title?: string;
  readonly categoryId?: number;
  readonly priority?: TodoPriority;
  readonly reminderMinutes?: number[] | null;
  readonly visibility?: TodoVisibility;
  readonly scheduledLocalTime?: string | null;
  /** 사용자가 시간을 고칠 때만 넘긴다. 그 시각은 이 시간대의 벽시계다. */
  readonly timezone?: string;
  readonly checklistTemplate?: readonly ChecklistTemplateItem[];
  readonly rule?: RepeatRule;
}

export type TodoSeriesDetailChanges = Omit<TodoSeriesChanges, "rule" | "checklistTemplate">;

export interface TodoSeriesDetails {
  readonly title: TodoTitle;
  readonly categoryId: number;
  readonly priority?: TodoPriority;
  readonly reminderMinutes?: number[] | null;
  readonly visibility: TodoVisibility;
  readonly scheduledLocalTime: string | null;
  readonly timezone: string;
}

/** target에 맞추려면 current에서 바꿔야 할 값만 돌려준다. 같은 값은 비워 회차별로 고친 내용을 덮지 않는다. */
export function changesToMatch(
  current: TodoSeriesDetails,
  target: TodoSeriesDetails,
): TodoSeriesDetailChanges {
  const { title, categoryId, visibility, scheduledLocalTime, timezone } = target;
  const isTimeSame =
    scheduledLocalTime === current.scheduledLocalTime &&
    (scheduledLocalTime == null || timezone === current.timezone);
  return {
    title: title.equals(current.title) ? undefined : title.value,
    categoryId: categoryId === current.categoryId ? undefined : categoryId,
    priority: target.priority === current.priority ? undefined : target.priority,
    reminderMinutes: isEqual(target.reminderMinutes, current.reminderMinutes)
      ? undefined
      : target.reminderMinutes,
    visibility: visibility === current.visibility ? undefined : visibility,
    scheduledLocalTime: isTimeSame ? undefined : scheduledLocalTime,
    timezone: isTimeSame || scheduledLocalTime == null ? undefined : timezone,
  };
}

export interface SeriesDetailState {
  title: TodoTitle;
  categoryId: number;
  priority: TodoPriority;
  reminders: TodoReminderMinutes;
  visibility: TodoVisibility;
  scheduledLocalTime: string | null;
  timezone: string;
}

export function patchSeriesDetails(
  current: SeriesDetailState,
  changes: TodoSeriesDetailChanges,
): SeriesDetailState | null {
  const next = {
    title: changes.title == null ? current.title : TodoTitle.create(changes.title),
    categoryId: changes.categoryId ?? current.categoryId,
    visibility: changes.visibility ?? current.visibility,
    priority: changes.priority ?? current.priority,
    reminders: current.reminders.patch(changes.reminderMinutes),
    scheduledLocalTime:
      typeof changes.scheduledLocalTime === "undefined"
        ? current.scheduledLocalTime
        : changes.scheduledLocalTime,
    timezone: changes.timezone ?? current.timezone,
  };
  const unchanged =
    current.title.equals(next.title) &&
    current.categoryId === next.categoryId &&
    current.visibility === next.visibility &&
    current.priority === next.priority &&
    current.reminders.equals(next.reminders) &&
    current.scheduledLocalTime === next.scheduledLocalTime &&
    current.timezone === next.timezone;
  return unchanged ? null : next;
}
