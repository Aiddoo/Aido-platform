import { z } from 'zod';

import { todoListResultSchema } from '../domains/todo-list.model';
import { todoSchema } from '../domains/todo.model';

const { priority, reminderMinutes } = todoSchema.shape;

// 기기에 남긴 할 일 목록 캐시를 복원할 때 검증한다. 같은 앱 버전의 업데이트로는 캐시가 비워지지 않아 두 칸이 없는 옛 값도 읽는다
export const storedTodoListResultSchema = todoListResultSchema.extend({
  todos: z.array(
    todoSchema.extend({
      priority: priority.default('NONE'),
      reminderMinutes: reminderMinutes.default(null),
    }),
  ),
});
