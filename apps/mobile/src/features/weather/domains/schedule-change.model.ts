import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { hasInstantPassed, type Instant, instantSchema } from '@src/shared/date/instant';
import { keyBy } from 'es-toolkit';
import { z } from 'zod';

/** 할 일 하나를 옮길 새 시각 */
const scheduleChangeSchema = z.object({
  todoId: z.int(),
  startsAt: instantSchema,
});
export type ScheduleChange = z.infer<typeof scheduleChangeSchema>;

export const ScheduleChangePolicy = {
  /** 고르는 사이 지워졌거나 완료된 할 일(다른 기기·알림 동작)은 옮기지 않는다 */
  getTargets<TTodo extends Pick<Todo, 'id' | 'completed'>>(
    changes: readonly ScheduleChange[],
    todos: readonly TTodo[],
  ): (ScheduleChange & { todo: TTodo })[] {
    const todosById = keyBy(todos, (todo) => todo.id);
    return changes.flatMap((change) => {
      const todo = todosById[change.todoId];
      return todo == null || todo.completed ? [] : [{ ...change, todo }];
    });
  },

  /** 고르는 사이 정시를 넘겨 이미 지난 시각이 된 변경. 지난 시각으로는 옮기지 않는다 */
  getExpired<TChange extends ScheduleChange>(changes: readonly TChange[], now: Instant): TChange[] {
    return changes.filter(({ startsAt }) => hasInstantPassed(startsAt, now));
  },
};
