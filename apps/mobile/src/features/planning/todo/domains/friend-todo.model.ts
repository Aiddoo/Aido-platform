import {
  type NudgeAvailability,
  nudgeAvailabilitySchema,
} from '@src/shared/domains/nudge-availability.model';
import { groupBy } from 'es-toolkit';
import { z } from 'zod';

import { todoListResultSchema } from './todo-list.model';
import { todoSchema } from './todo.model';

// 콕 상태는 보는 사람마다 달라 친구의 할 일에만 있다
export const friendTodoSchema = todoSchema.extend({ nudgeAvailability: nudgeAvailabilitySchema });
export type FriendTodo = z.infer<typeof friendTodoSchema>;

export const friendTodoListResultSchema = todoListResultSchema.extend({
  todos: z.array(friendTodoSchema),
});
export type FriendTodoListResult = z.infer<typeof friendTodoListResultSchema>;

export interface FriendTodoCategoryGroup {
  category: FriendTodo['category'];
  todos: FriendTodo[];
}

export const FriendTodoListPolicy = {
  // 친구의 카테고리 목록은 받지 않아 할 일이 가진 카테고리로 묶는다. 할 일이 있는 카테고리만 나온다
  groupByCategory(list: FriendTodoListResult): FriendTodoCategoryGroup[] {
    return Object.values(groupBy(list.todos, (todo) => todo.category.id)).flatMap((todos) => {
      const [first] = todos;
      return first == null ? [] : [{ category: first.category, todos }];
    });
  },

  getRemainingCount(list: FriendTodoListResult): number {
    return list.todos.filter((todo) => !todo.completed).length;
  },

  findNudgeAvailability(list: FriendTodoListResult, todoId: number): NudgeAvailability | null {
    return list.todos.find((todo) => todo.id === todoId)?.nudgeAvailability ?? null;
  },

  // 바뀐 줄만 새 값이 된다. 그 할 일이 없으면 받은 목록을 그대로 돌린다
  withNudgeAvailability(
    list: FriendTodoListResult,
    { todoId, nudgeAvailability }: { todoId: number; nudgeAvailability: NudgeAvailability },
  ): FriendTodoListResult {
    if (this.findNudgeAvailability(list, todoId) == null) {
      return list;
    }
    return {
      ...list,
      todos: list.todos.map((todo) => (todo.id === todoId ? { ...todo, nudgeAvailability } : todo)),
    };
  },
};
