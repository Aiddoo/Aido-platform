import type {
  changeTodoCategorySchema,
  reorderTodoSchema,
  toggleTodoCompleteSchema,
  updateTodoScheduleSchema,
  updateTodoSchedulesSchema,
} from '@aido/api/contracts/todo/v1';
import type { z } from 'zod';

import type { TodoFormValues } from './todo-form.schema';

export type TodoCompletionChange = z.infer<typeof toggleTodoCompleteSchema>;
export type TodoCategoryMove = z.infer<typeof changeTodoCategorySchema>;
export type TodoReorder = z.infer<typeof reorderTodoSchema>;
export type TodoScheduleChange = z.infer<typeof updateTodoScheduleSchema>;
export type TodoSchedulesChange = z.infer<typeof updateTodoSchedulesSchema>;

/** 한 번에 만드는 할 일 여러 개. 모두 만들거나 하나도 만들지 않는다 */
export interface TodoBatch {
  /** 응답을 받지 못해 다시 보낼 때 같은 값을 쓰면 서버가 처음 만든 할 일을 돌려준다 */
  requestId: string;
  todos: readonly { values: TodoFormValues; subTodoTitles: readonly string[] }[];
}

/** 작성 창을 어떻게 썼는지. 제목·하위 할 일 글은 담지 않고 수와 여부만 센다 */
export interface TodoComposition {
  subTodoCount: number;
  /** 제목에 쓴 날짜·시각·반복을 읽어 채웠는지 */
  hasTitleSchedule: boolean;
  /** "하나 더 만들기"로 다른 할 일을 채워 열었는지 */
  isCopy: boolean;
}
