import { createTodoSchema } from '@aido/api/contracts/todo/v1';
import { dateKeyFieldSchema } from '@src/shared/date/date-key';
import { trimmed } from '@src/shared/schemas/trimmed.schema';
import { z } from 'zod';

import { todoRepeatSchema } from '../domains/todo-repeat.model';

const { title, categoryId, scheduledTime, isAllDay, priority, reminderMinutes, visibility } =
  createTodoSchema.shape;

/** 할 일 만들기·고치기·메모 옮기기 폼. 날짜는 앱 시간대의 날짜 key이고 반복은 앱 모델이다 */
export const todoFormSchema = z.object({
  title: trimmed(title),
  categoryId,
  startDate: dateKeyFieldSchema,
  endDate: dateKeyFieldSchema.nullable(),
  scheduledTime: scheduledTime.unwrap(),
  isAllDay: isAllDay.unwrap(),
  priority,
  reminderMinutes,
  visibility: visibility.unwrap(),
  repeat: todoRepeatSchema.nullable(),
});

export type TodoFormValues = z.infer<typeof todoFormSchema>;

/** 할 일 작성 창(만들기·고치기) 폼. 우선순위와 알림도 늘 값을 갖는다 */
export const todoComposerFormSchema = todoFormSchema.extend({
  priority: priority.unwrap(),
  reminderMinutes: reminderMinutes.unwrap(),
});

export type TodoComposerFormValues = z.infer<typeof todoComposerFormSchema>;
