import type {
  changeTodoCategorySchema,
  reorderTodoSchema,
  toggleTodoCompleteSchema,
  updateTodoScheduleSchema,
} from '@aido/api/contracts/todo/v1';
import type { z } from 'zod';

export type TodoCompletionChange = z.infer<typeof toggleTodoCompleteSchema>;
export type TodoCategoryMove = z.infer<typeof changeTodoCategorySchema>;
export type TodoReorder = z.infer<typeof reorderTodoSchema>;
export type TodoScheduleChange = z.infer<typeof updateTodoScheduleSchema>;

/** 작성 창을 어떻게 썼는지. 제목·하위 할 일 글은 담지 않고 수와 여부만 센다 */
export interface TodoComposition {
  subTodoCount: number;
  /** 제목에 쓴 날짜·시각·반복을 읽어 채웠는지 */
  hasTitleSchedule: boolean;
  /** "하나 더 만들기"로 다른 할 일을 채워 열었는지 */
  isCopy: boolean;
}
