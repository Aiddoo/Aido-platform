import { createTodoCategorySummary } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { defineFixture } from '@src/testing/fixture';
import type { z } from 'zod';

import { friendTodoListResultSchema, friendTodoSchema } from '../domains/friend-todo.model';
import { subTodoSchema } from '../domains/sub-todo.model';
import { todoListResultSchema } from '../domains/todo-list.model';
import { todoSchema } from '../domains/todo.model';

export const createSubTodo = defineFixture(subTodoSchema, {
  id: 1,
  title: '테스트 항목',
  completed: false,
});

const PARENT_TODO: z.input<typeof todoSchema> = {
  id: 1,
  title: '테스트 할일',
  startDate: '2026-03-08',
  endDate: null,
  occurrenceDate: null,
  category: createTodoCategorySummary(),
  completed: false,
  localTime: null,
  scheduledAt: null,
  isAllDay: false,
  priority: 'NONE',
  reminderMinutes: null,
  visibility: 'PUBLIC',
  recurrenceGroupId: null,
  repeat: null,
  subTodos: [],
  commentCount: 0,
};

export const createParentTodo = defineFixture(todoSchema, PARENT_TODO);

export const createFriendTodo = defineFixture(friendTodoSchema, {
  ...PARENT_TODO,
  nudgeAvailability: { state: 'AVAILABLE', availableAt: null },
});

export const createTodoListResult = defineFixture(todoListResultSchema, {
  todos: [],
  hasNext: false,
  nextCursor: null,
});

export const createFriendTodoListResult = defineFixture(friendTodoListResultSchema, {
  todos: [],
  hasNext: false,
  nextCursor: null,
});
