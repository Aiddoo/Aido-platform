import { z } from 'zod';

import { todoCreateFormSchema } from './todo-create-form.schema';

const { priority, reminderMinutes } = todoCreateFormSchema.shape;

export const todoCreateDraftSchema = todoCreateFormSchema.extend({
  // 제목 한도를 두지 않는다. 쓰던 글자를 잃지 않게 저장할 때만 검사한다
  title: z.string(),
  // 예전에 저장한 초안에는 고르지 않은 두 칸이 없다
  priority: priority.default('NONE'),
  reminderMinutes: reminderMinutes.default(null),
});
