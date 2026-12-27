import { timeOfDaySchema } from '@aido/api/common';
import {
  TODO_EDIT_SCOPES,
  TODO_LIMITS,
  TODO_PRIORITIES,
  TODO_REMINDER_LIMITS,
  type TodoPriority,
} from '@aido/api/vocabulary';
import { todoCategorySummarySchema } from '@src/features/planning/category/domains/todo-category.model';
import { dateKeySchema, type DateKey } from '@src/shared/date/date-key';
import { type Instant, instantSchema } from '@src/shared/date/instant';
import { toHHmm } from '@src/shared/date/zoned';
import { isOptimisticId } from '@src/shared/domains/optimistic-id.model';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { isEqual, pick } from 'es-toolkit';
import { z } from 'zod';

import { type SubTodo, subTodoSchema } from './sub-todo.model';
import { isReminderTurnedOff } from './todo-reminder.model';
import { type TodoEditScope, todoRepeatSchema } from './todo-repeat.model';
import {
  createTodoDateSpan,
  findShiftedEndDate,
  hasScheduledTimeChanged,
  type TodoDateSpan,
  todoScheduleSchema,
  type TodoTimeChoice,
} from './todo-schedule.model';
import { isPrivateVisibility, todoVisibilitySchema } from './todo-visibility.model';

const todoPreferenceFields = {
  priority: z.enum(TODO_PRIORITIES),
  /** null은 기본 알림, 빈 배열은 끔 */
  reminderMinutes: z
    .array(z.int().min(TODO_REMINDER_LIMITS.MIN_MINUTES).max(TODO_REMINDER_LIMITS.MAX_MINUTES))
    .max(TODO_REMINDER_LIMITS.MAX_COUNT)
    .nullable(),
};
export const todoSchema = z.object({
  id: z.int(),
  title: z.string(),
  completed: z.boolean(),
  isAllDay: z.boolean(),
  ...todoPreferenceFields,
  visibility: todoVisibilitySchema,
  recurrenceGroupId: z.string().nullable(),
  commentCount: z.int().nonnegative(),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable(),
  /** 반복이 정한 원래 날짜. 다른 날로 옮겨도 남는다. 반복이 아니거나 친구 할 일이면 null */
  occurrenceDate: dateKeySchema.nullable(),
  category: todoCategorySummarySchema,
  /** 사용자가 고른 벽시계(HH:mm). 어디서든 이 시각이라 표시와 수정 기본값은 이 값만 쓴다. 종일은 null */
  localTime: timeOfDaySchema.nullable(),
  /** 서버가 벽시계 칸을 비워 둔 시간 행의 시각을 표시 때 시간대로 계산하려고 순간을 함께 둔다. 시간 없는 할 일은 null */
  scheduledAt: instantSchema.nullable(),
  /** 단일 할 일이나 규칙이 없는 옛 묶음, 친구 할 일은 null */
  repeat: todoRepeatSchema.nullable(),
  subTodos: z.array(subTodoSchema),
});
export type Todo = z.infer<typeof todoSchema>;

/** 할 일 고치기에서 바꿀 수 있는 칸. 작성·수정 폼 값에서 반복을 뺀 모양이다 */
export const todoEditableFieldsSchema = todoScheduleSchema.omit({ repeat: true }).extend({
  title: todoSchema.shape.title,
  ...todoPreferenceFields,
  visibility: todoVisibilitySchema,
  categoryId: todoSchema.shape.category.shape.id,
});

/** 고친 칸만 담는다. 없는 칸은 서버가 그대로 두고 null은 비운다 */
export type TodoFieldChanges = Partial<z.infer<typeof todoEditableFieldsSchema>>;

// 캘린더 일정처럼 긴 글에서 한 줄 제목을 만든다. 서버 제목 한도까지 담고 글자를 반으로 자르지 않는다
export function createTodoTitle(text: string): string {
  return truncateGraphemes(createSingleLineTitle(text), TODO_LIMITS.TITLE_MAX_LENGTH);
}

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/u;

/** 붙여넣은 글을 빈 줄을 뺀 줄로 나눈다 */
export function splitTodoTitleLines(text: string): string[] {
  return text
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** 제목은 한 줄이다. 붙여넣은 줄은 글자를 잃지 않게 빈칸으로 잇고, 한 줄이면 쓰는 중인 앞뒤 빈칸까지 그대로 둔다 */
export function createSingleLineTitle(text: string): string {
  return LINE_BREAK.test(text) ? splitTodoTitleLines(text).join(' ') : text;
}

// 폼 스키마·서버와 같이 앞뒤 공백을 빼고 센다
export function isTodoTitleTooLong(title: string): boolean {
  return TODO_LIMITS.TITLE_MAX_LENGTH < title.trim().length;
}

// 할 일이 아직 없는 작성 폼도 묻는다. 고르지 않은 칸과 '없음'은 같다
export function hasTodoPriority(priority: TodoPriority | undefined): boolean {
  return priority != null && priority !== 'NONE';
}

function withSubTodos(todo: Todo, subTodos: SubTodo[]): Todo {
  return { ...todo, subTodos };
}

export const TodoPolicy = {
  findSubTodo(todo: Todo, subTodoId: number): SubTodo | null {
    return todo.subTodos.find((subTodo) => subTodo.id === subTodoId) ?? null;
  },

  // 지우기 전의 항목과 그 자리. 실패하면 그 자리에 되돌린다. 목록에 없는 항목은 되돌릴 것이 없다
  findSubTodoSnapshot(todo: Todo, subTodoId: number): { subTodo: SubTodo; index: number } | null {
    const index = todo.subTodos.findIndex((subTodo) => subTodo.id === subTodoId);
    const subTodo = todo.subTodos[index];
    return subTodo == null ? null : { subTodo, index };
  },

  isRecurringTodo(todo: Todo): boolean {
    return todo.recurrenceGroupId != null;
  },

  // 규칙 없는 묶음(이관에서 패턴을 잃음)은 서버가 범위 수정·끝내기를 받지 않아 "이 할 일만"으로 다룬다
  hasRepeatRule(todo: Todo): boolean {
    return this.isRecurringTodo(todo) && todo.repeat != null;
  },

  // 규칙 없는 묶음의 회차는 서버가 반복 전환을 받지 않는다(TODO_0845)
  canChangeRepeat(todo: Todo): boolean {
    return !this.isRecurringTodo(todo) || this.hasRepeatRule(todo);
  },

  // 단일 할 일은 묻지 않으므로 비어 있다. 규칙 없는 묶음은 "이후"의 기준이 없다
  getDeleteScopes(todo: Todo): readonly TodoEditScope[] {
    if (!this.isRecurringTodo(todo)) {
      return [];
    }
    return this.hasRepeatRule(todo) ? TODO_EDIT_SCOPES : ['THIS_ONLY', 'ALL'];
  },

  isMultiDayTodo(todo: Todo): boolean {
    return todo.endDate != null && todo.endDate !== todo.startDate;
  },

  isOptimisticTodo(todo: Todo): boolean {
    return isOptimisticId(todo.id);
  },

  isReminderTurnedOff(todo: Todo): boolean {
    return isReminderTurnedOff(todo.reminderMinutes);
  },

  // 시각이 있는 남은 할 일이 울리지 않는지. 끝낸 일과 종일은 울릴 것이 없어 알리지 않는다
  isReminderSilent(todo: Todo, isPushOff: boolean): boolean {
    const hasTime = !todo.isAllDay && (todo.localTime != null || todo.scheduledAt != null);
    return hasTime && !todo.completed && (isPushOff || this.isReminderTurnedOff(todo));
  },

  isPrivateTodo(todo: Todo): boolean {
    return isPrivateVisibility(todo.visibility);
  },

  getDateSpan(todo: Todo): TodoDateSpan {
    return createTodoDateSpan(todo.startDate, todo.endDate);
  },

  isTodoOnDate(todo: Todo, date: DateKey): boolean {
    const { startDate, endDate } = this.getDateSpan(todo);
    return startDate <= date && date <= endDate;
  },

  // 끝난 날이 지났는데 끝내지 못한 할 일. 반복은 다음 회차가 따로 오고 임시 행은 서버가 아직 모른다
  isCarryOver(todo: Todo, todayKey: DateKey): boolean {
    return (
      !todo.completed &&
      !this.isRecurringTodo(todo) &&
      !this.isOptimisticTodo(todo) &&
      this.getDateSpan(todo).endDate < todayKey
    );
  },

  findShiftedEndDate(todo: Todo, startDate: DateKey): DateKey | null {
    return findShiftedEndDate(todo, startDate);
  },

  // 서버가 준 벽시계는 어디서든 그 시각이고 칸을 비워 둔 시간 행만 순간을 시간대로 읽는다. 종일·시간 없음은 null
  findLocalTime(todo: Todo, timezone: string): string | null {
    if (todo.isAllDay) {
      return null;
    }
    if (todo.localTime != null) {
      return todo.localTime;
    }
    return todo.scheduledAt == null ? null : toHHmm(todo.scheduledAt, timezone);
  },

  // 고른 시간이 지금과 같으면 저장할 것이 없다
  hasTimeChanged(todo: Todo, picked: TodoTimeChoice, timezone: string): boolean {
    return hasScheduledTimeChanged(picked, {
      isAllDay: todo.isAllDay,
      scheduledTime: this.findLocalTime(todo, timezone),
    });
  },

  // 여러 날 할 일도 시작일로 본다. "오늘 하기·내일 하기"가 이 날을 기준으로 옮긴다
  isTodoStartingOn(todo: Todo, date: DateKey): boolean {
    return todo.startDate === date;
  },

  // 일정 저장에 보내는 네 값. 일정을 되돌릴 때 옮기기 전 값을 이대로 다시 보낸다
  getScheduleValues(
    todo: Todo,
    timezone: string,
  ): Pick<Todo, 'startDate' | 'endDate' | 'isAllDay'> & { scheduledTime: string | null } {
    return {
      startDate: todo.startDate,
      endDate: todo.endDate,
      scheduledTime: this.findLocalTime(todo, timezone),
      isAllDay: todo.isAllDay,
    };
  },

  // 옮긴 뒤 저장된 일정 그대로일 때만 되돌릴 수 있다. 그사이 다시 고쳤으면 그 값이 더 새 뜻이다
  canRestoreSchedule(todo: Todo, { moved, timezone }: { moved: Todo; timezone: string }): boolean {
    return isEqual(this.getScheduleValues(todo, timezone), this.getScheduleValues(moved, timezone));
  },

  // 옮긴 카테고리에 그대로 있을 때만 되돌릴 수 있다. 일정과 같은 까닭이다
  canRestoreCategory(todo: Todo, moved: Todo): boolean {
    return todo.category.id === moved.category.id;
  },

  // 새 시작일보다 앞선 끝 날짜는 지운다. 기간 길이를 지키는 findShiftedEndDate와 다르다
  getDatesMovedTo(todo: Todo, startDate: DateKey): Pick<Todo, 'startDate' | 'endDate'> {
    return {
      startDate,
      endDate: todo.endDate != null && todo.endDate < startDate ? null : todo.endDate,
    };
  },

  withDatesMovedTo(todo: Todo, startDate: DateKey): Todo {
    return { ...todo, ...this.getDatesMovedTo(todo, startDate) };
  },

  // 날짜는 두고 시각만 옮긴다. 종일이었으면 시간 있는 할 일이 된다
  withTimeMovedTo(
    todo: Todo,
    { startsAt, timezone }: { startsAt: Instant; timezone: string },
  ): Todo {
    return {
      ...todo,
      isAllDay: false,
      localTime: toHHmm(startsAt, timezone),
      scheduledAt: startsAt,
    };
  },

  // 옮긴 뒤 바꾼 제목과 완료는 두고 일정만 옮기기 전으로 돌린다
  withScheduleRestored(todo: Todo, { before }: { before: Todo }): Todo {
    return {
      ...todo,
      ...pick(before, ['startDate', 'endDate', 'isAllDay', 'localTime', 'scheduledAt']),
    };
  },

  // 할 일만 끝내거나 푼다. 하위 할 일의 완료는 그대로다
  withCompleted(todo: Todo, isCompleted: boolean): Todo {
    return { ...todo, completed: isCompleted };
  },

  withSubTodoCompleted(todo: Todo, subTodoId: number, completed: boolean): Todo {
    return withSubTodos(
      todo,
      todo.subTodos.map((subTodo) =>
        subTodo.id === subTodoId ? { ...subTodo, completed } : subTodo,
      ),
    );
  },

  // 서버와 같은 규칙이다. 끝낸 일에 항목을 더하면 남은 일이 생겨 완료가 풀린다
  withSubTodoAdded(todo: Todo, subTodo: SubTodo): Todo {
    return { ...withSubTodos(todo, [...todo.subTodos, subTodo]), completed: false };
  },

  withSubTodoRemoved(todo: Todo, subTodoId: number): Todo {
    return withSubTodos(
      todo,
      todo.subTodos.filter((subTodo) => subTodo.id !== subTodoId),
    );
  },

  withSubTodoRenamed(todo: Todo, subTodoId: number, title: string): Todo {
    return withSubTodos(
      todo,
      todo.subTodos.map((subTodo) => (subTodo.id === subTodoId ? { ...subTodo, title } : subTodo)),
    );
  },

  withSubTodoRestored(todo: Todo, { subTodo, index }: { subTodo: SubTodo; index: number }): Todo {
    if (todo.subTodos.some(({ id }) => id === subTodo.id)) {
      return todo;
    }
    return withSubTodos(todo, [
      ...todo.subTodos.slice(0, index),
      subTodo,
      ...todo.subTodos.slice(index),
    ]);
  },

  // 받은 순서대로 놓는다. 순서를 정할 때 없던 항목(그 사이 추가)은 뒤에 남긴다
  withSubTodosOrdered(todo: Todo, subTodoIds: readonly number[]): Todo {
    const listed = subTodoIds.flatMap((id) => todo.subTodos.filter((subTodo) => subTodo.id === id));
    const rest = todo.subTodos.filter((subTodo) => !subTodoIds.includes(subTodo.id));
    return withSubTodos(todo, [...listed, ...rest]);
  },

  // 임시 항목을 응답에 새로 생긴 같은 제목의 항목으로 바꾼다. 다른 항목의 진행 중인 변경은 지킨다
  withSubTodoConfirmed(
    todo: Todo,
    optimisticId: number,
    saved: { subTodos: readonly SubTodo[] },
  ): Todo {
    const optimistic = todo.subTodos.find((subTodo) => subTodo.id === optimisticId);
    const confirmed = saved.subTodos.find(
      (subTodo) =>
        subTodo.title === optimistic?.title && !todo.subTodos.some(({ id }) => id === subTodo.id),
    );
    if (confirmed == null) {
      return todo;
    }
    return withSubTodos(
      todo,
      todo.subTodos.map((subTodo) => (subTodo.id === optimisticId ? confirmed : subTodo)),
    );
  },
};
