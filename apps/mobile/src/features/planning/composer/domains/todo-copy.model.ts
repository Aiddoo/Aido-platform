import { findShiftedEndDate } from '@src/features/planning/todo/domains/todo-schedule.model';
import {
  type Todo,
  todoEditableFieldsSchema,
  TodoPolicy,
} from '@src/features/planning/todo/domains/todo.model';
import type { DateKey } from '@src/shared/date/date-key';
import { z } from 'zod';

/** "하나 더 만들기"가 새 할 일로 가져가는 값. 반복·완료·댓글·응원은 가져가지 않는다 */
const todoCopySchema = todoEditableFieldsSchema.extend({
  subTodoTitles: z.array(z.string()),
});
export type TodoCopy = z.infer<typeof todoCopySchema>;

interface TodoCopyMoment {
  todayKey: DateKey;
  timezone: string;
}

// 지난 할 일은 오늘로 옮기고 여러 날 기간은 길이를 지킨다. 반복 회차는 그날 하루짜리가 되고 하위 할 일은 완료 표시 없이 제목만 간다
export function createTodoCopy(todo: Todo, { todayKey, timezone }: TodoCopyMoment): TodoCopy {
  const startDate = todo.startDate < todayKey ? todayKey : todo.startDate;
  return {
    title: todo.title,
    categoryId: todo.category.id,
    startDate,
    endDate: findShiftedEndDate(todo.startDate, todo.endDate, startDate),
    scheduledTime: TodoPolicy.findLocalTime(todo, timezone),
    isAllDay: todo.isAllDay,
    priority: todo.priority,
    reminderMinutes: todo.reminderMinutes,
    visibility: todo.visibility,
    subTodoTitles: todo.subTodos.map((subTodo) => subTodo.title),
  };
}
