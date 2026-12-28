import { dailyCompletionsRangeResponseSchema } from '@aido/api/contracts/daily-completion/v1';
import { todoDetailsResponseSchema } from '@aido/api/contracts/todo-comment/v1';
import {
  friendTodoListItemSchema,
  friendTodoListResponseSchema,
  todoItemResponseSchema,
  todoResourceLimitsResponseSchema,
} from '@aido/api/contracts/todo/v1';
import { ErrorCode, type ErrorCodeType } from '@aido/api/errors';
import { createTodoCategorySummaryDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createApiError } from '@src/testing/api-error';
import { createDateKey } from '@src/testing/date-key';
import { defineFixture } from '@src/testing/fixture';

import { todoDetailsSchema } from '../domains/todo-details.model';
import { todoSummarySchema } from '../domains/todo-summary.model';
import { todoComposerFormSchema } from '../schemas/todo-form.schema';
import {
  lenientTodoSchema,
  todoListEnvelopeSchema,
  type TodoResponse,
} from '../schemas/todo-response.schema';
import { createParentTodo } from './sub-todo.fixtures';

export const createTodoSummary = defineFixture(todoSummarySchema, {
  date: createDateKey('2026-07-14'),
  totalTodos: 0,
  completedTodos: 0,
  completionRate: 0,
  isComplete: false,
  currentStreak: 0,
  topTodos: [],
});

export const createTodoResourceLimitsDto = defineFixture(todoResourceLimitsResponseSchema, {
  maxPerCategory: 300,
  categories: [
    { categoryId: 1, remainingCount: 295 },
    { categoryId: 2, remainingCount: 297 },
  ],
});

const TODO_DTO: TodoResponse = {
  id: 1,
  userId: 'clz7x5p8k0010qz0z8z8z8z8z',
  title: '테스트 할일',
  sortOrder: 0,
  startDate: '2026-03-08',
  endDate: null,
  category: createTodoCategorySummaryDto(),
  completed: false,
  completedAt: null,
  scheduledTime: '2026-03-08T09:00:00.000Z',
  scheduledLocalTime: null,
  isAllDay: false,
  visibility: 'PUBLIC',
  recurrenceGroupId: null,
  repeat: null,
  items: [],
  itemStats: { total: 0, completed: 0 },
  commentCount: 0,
  createdAt: '2026-03-08T00:00:00.000Z',
  updatedAt: '2026-03-08T00:00:00.000Z',
};

export const createTodoDto = defineFixture(lenientTodoSchema, TODO_DTO);

export const createTodoListResponseDto = defineFixture(todoListEnvelopeSchema, {
  items: [TODO_DTO],
  pagination: { hasNext: false, nextCursor: null, size: 20 },
});

export const createFriendTodoDto = defineFixture(friendTodoListItemSchema, {
  ...TODO_DTO,
  nudgeAvailability: { state: 'AVAILABLE', availableAt: null },
});

export const createFriendTodoListResponseDto = defineFixture(friendTodoListResponseSchema, {
  items: [],
  pagination: { hasNext: false, nextCursor: null, size: 20 },
});

export const createDailyCompletionsDto = defineFixture(dailyCompletionsRangeResponseSchema, {
  completions: [
    {
      date: '2026-03-01',
      totalTodos: 5,
      completedTodos: 3,
      isComplete: false,
      completionRate: 60,
      categoryColors: ['#FF6B43'],
      categoryBreakdown: [{ categoryId: 1, color: '#FF6B43', totalTodos: 5, completedTodos: 3 }],
    },
  ],
  totalCompleteDays: 1,
  dateRange: { startDate: '2026-03-01', endDate: '2026-03-31' },
});

export const createTodoItemResponseDto = defineFixture(todoItemResponseSchema, {
  id: 1,
  title: '테스트 항목',
  completed: false,
  sortOrder: 0,
  createdAt: '2026-03-08T00:00:00.000Z',
  updatedAt: '2026-03-08T00:00:00.000Z',
});

export function createTodoApiError({
  code = ErrorCode.TODO_0801,
  message = '할일을 찾을 수 없어요',
  status,
  details,
}: Partial<{
  code: ErrorCodeType;
  message: string;
  status: number;
  details: Record<string, unknown>;
}> = {}) {
  return createApiError(code, { message, status, details });
}

export const createTodoDetails = defineFixture(todoDetailsSchema, {
  todo: createParentTodo(),
  owner: { id: 'clz7x5p8k0010qz0z8z8z8z8z', name: '친구', profileImage: null },
  permissions: { canEdit: false, canComment: true, canThank: false },
  nudgeAvailability: { state: 'AVAILABLE', availableAt: null },
  metrics: { viewCount: 0, commentCount: 0 },
});

/** 할 일 상세 응답. 기본은 내가 쓴 할 일이라 고치고 댓글을 달 수 있다 */
export const createTodoDetailsDto = defineFixture(todoDetailsResponseSchema, {
  todo: TODO_DTO,
  owner: {
    id: TODO_DTO.userId,
    name: '나',
    userTag: 'TEST2025',
    profileImage: null,
  },
  permissions: { canEdit: true, canComment: true, canNudge: false, canThank: false },
  metrics: { viewCount: 0, commentCount: 0 },
});

/** 작성 시트의 기본값과 같은 하루짜리 종일 할 일 폼 값 */
export const createTodoFormValues = defineFixture(todoComposerFormSchema, {
  title: '테스트 할일',
  categoryId: 1,
  startDate: createDateKey('2026-03-08'),
  endDate: null,
  scheduledTime: null,
  isAllDay: true,
  priority: 'NONE',
  reminderMinutes: null,
  visibility: 'PUBLIC',
  repeat: null,
});

/** 하위 할 일 없이 직접 쓴 할 일. 만들기 mutation을 바로 부르는 테스트가 폼 값에 덧붙인다 */
export const PLAIN_TODO_CREATION = {
  subTodoTitles: [],
  composition: { subTodoCount: 0, hasTitleSchedule: false, isCopy: false },
} as const;
