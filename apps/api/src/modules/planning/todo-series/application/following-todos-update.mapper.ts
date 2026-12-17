import type { TodoPriority, TodoVisibility } from "@aido/api/vocabulary";
import { isEqual } from "es-toolkit";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";

import { TodoReminderMinutes } from "../../shared/domain/todo-reminder-minutes.vo.js";
import type { TodoOccurrencePatch } from "../../todos/application/ports/todo-occurrence-writer.port.js";
import { RepeatRule, type RepeatSpec } from "../domain/repeat-rule.vo.js";
import type {
  TodoSeriesChanges,
  TodoSeriesDetailChanges,
} from "../domain/series-changes.domain-service.js";
import type { TodoSeries } from "../domain/todo-series.aggregate.js";
export interface UpdateFollowingTodosInput {
  readonly id: number;
  readonly userId: string;
  /** 요청의 기기 시간대. 시간을 고칠 때만 그 시각의 시간대로 규칙에 저장한다. */
  readonly timezone: string;
  readonly title?: string;
  readonly categoryId?: number;
  readonly priority?: TodoPriority;
  readonly reminderMinutes?: number[] | null;
  readonly visibility?: TodoVisibility;
  /** HH:mm. null은 시간 지우기, 생략은 유지다. */
  readonly scheduledTime?: string | null;
  readonly isAllDay?: boolean;
  readonly repeat?: RepeatSpec;
  readonly checklist?: readonly { readonly title: string }[];
}

export interface FollowingEdit {
  /** 규칙이 바뀔 때만 새 규칙이다 */
  readonly changedRule: RepeatRule | null;
  readonly checklistChanged: boolean;
  readonly details: TodoSeriesDetailChanges;
}

export function toFollowingEdit(
  input: UpdateFollowingTodosInput,
  series: TodoSeries,
): FollowingEdit {
  const rule = input.repeat == null ? null : RepeatRule.create(input.repeat);
  const scheduledLocalTime = resolveLocalTime(input);
  return {
    changedRule: rule == null || rule.equals(series.rule) ? null : rule,
    checklistChanged:
      input.checklist != null && !isEqual(input.checklist, series.checklistTemplate),
    details: {
      title: input.title,
      categoryId: input.categoryId,
      priority: input.priority,
      reminderMinutes:
        typeof input.reminderMinutes === "undefined"
          ? undefined
          : TodoReminderMinutes.create(input.reminderMinutes).toPrimitives(),
      visibility: input.visibility,
      scheduledLocalTime,
      timezone: scheduledLocalTime == null ? undefined : input.timezone,
    },
  };
}

export function toOccurrencePatch(
  changes: Pick<
    TodoSeriesChanges,
    "title" | "categoryId" | "visibility" | "priority" | "reminderMinutes"
  >,
): TodoOccurrencePatch {
  return {
    title: changes.title,
    categoryId:
      changes.categoryId == null ? undefined : TodoCategoryId.reconstitute(changes.categoryId),
    priority: changes.priority,
    reminderMinutes: changes.reminderMinutes,
    visibility: changes.visibility,
  };
}

function resolveLocalTime(input: UpdateFollowingTodosInput): string | null | undefined {
  // oxlint-disable-next-line aido/no-strict-nullish -- 생략은 유지, null은 시간 지우기다
  if (input.scheduledTime !== undefined) {
    return input.scheduledTime;
  }
  return input.isAllDay === true ? null : undefined;
}
