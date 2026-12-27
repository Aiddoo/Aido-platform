import { todoDetailsResponseSchema } from '@aido/api/contracts/todo-comment/v1';
import {
  createTodoBatchResponseSchema,
  createTodoResponseSchema,
  friendTodoListItemSchema,
  friendTodoListResponseSchema,
  reorderTodoResponseSchema,
  searchTodosResponseSchema,
  todoListResponseSchema,
  todoRepeatSchema,
  todoSchema,
  updateTodoResponseSchema,
} from '@aido/api/contracts/todo/v1';
import { z } from 'zod';

/** 새 서버의 모르는 반복 빈도 하나로 응답을 버리지 않고 규칙 모르는 회차(`repeat: null`, 화면은 `↻ 반복`)로 읽는다 */
const lenientRepeatSchema = todoRepeatSchema.nullable().optional().catch(null);
/** 계약은 선택 칸이지만 지금 서버는 벽시계 시각(종일이면 null)을 항상 보낸다 */
export const lenientTodoSchema = todoSchema
  .extend({ repeat: lenientRepeatSchema })
  .required({ scheduledLocalTime: true });
export type TodoResponse = z.output<typeof lenientTodoSchema>;

export const todoListEnvelopeSchema = todoListResponseSchema.extend({
  items: z.array(lenientTodoSchema),
});
export type TodoListEnvelope = z.output<typeof todoListEnvelopeSchema>;
export const friendTodoListEnvelopeSchema = friendTodoListResponseSchema.extend({
  items: z.array(friendTodoListItemSchema.required({ scheduledLocalTime: true })),
});
export type FriendTodoListEnvelope = z.output<typeof friendTodoListEnvelopeSchema>;
export const searchTodosEnvelopeSchema = searchTodosResponseSchema.extend({
  items: z.array(lenientTodoSchema),
});
export type SearchTodosEnvelope = z.output<typeof searchTodosEnvelopeSchema>;
export const createTodoEnvelopeSchema = createTodoResponseSchema.extend({
  todo: lenientTodoSchema,
});
export const createTodoBatchEnvelopeSchema = createTodoBatchResponseSchema.extend({
  todos: z.array(lenientTodoSchema),
});
/** 반복으로 만들면 서버는 규칙을 항상 싣는다. 계약의 선택 칸을 앱에서는 필수로 읽는다 */
export const createRepeatingTodoEnvelopeSchema = createTodoEnvelopeSchema.required({
  series: true,
});
export const updateTodoEnvelopeSchema = updateTodoResponseSchema.extend({
  todo: lenientTodoSchema,
});
export const reorderTodoEnvelopeSchema = reorderTodoResponseSchema.extend({
  todo: lenientTodoSchema,
});
export const todoDetailsEnvelopeSchema = todoDetailsResponseSchema.extend({
  todo: lenientTodoSchema.extend({
    nudgeAvailability: todoDetailsResponseSchema.shape.todo.shape.nudgeAvailability,
  }),
});
export type TodoDetailsEnvelope = z.output<typeof todoDetailsEnvelopeSchema>;
