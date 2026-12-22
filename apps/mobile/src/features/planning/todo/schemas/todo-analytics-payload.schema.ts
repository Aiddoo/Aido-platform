import { DEFAULT_TODO_REMINDER_MINUTES } from '@aido/api/vocabulary';
import type { z } from 'zod';

import { type TodoFormValues, todoFormSchema } from './todo-form.schema';

const todoPreferenceMetricsSchema = todoFormSchema
  .pick({ priority: true, reminderMinutes: true, isAllDay: true })
  .transform(({ priority = 'NONE', reminderMinutes, isAllDay }) => {
    if (isAllDay) {
      return { priority, reminder_mode: 'all_day', reminder_count: 0 } as const;
    }
    if (reminderMinutes == null) {
      return {
        priority,
        reminder_mode: 'default',
        reminder_count: DEFAULT_TODO_REMINDER_MINUTES.length,
      } as const;
    }
    return {
      priority,
      reminder_mode: reminderMinutes.length === 0 ? 'off' : 'custom',
      reminder_count: reminderMinutes.length,
    } as const;
  });

export type TodoPreferenceMetrics = z.output<typeof todoPreferenceMetricsSchema>;

// 분석 값의 검증 실패로 성공한 저장이 실패 처리되지 않도록 추가 지표만 생략한다.
export function toTodoPreferenceMetrics(
  todo: Pick<TodoFormValues, 'priority' | 'reminderMinutes' | 'isAllDay'>,
): TodoPreferenceMetrics | undefined {
  return todoPreferenceMetricsSchema.safeParse(todo).data;
}
