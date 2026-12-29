import {
  todoCategoryDeletionPreviewSchema as todoCategoryDeletionPreviewDtoSchema,
  todoCategoryListResponseSchema,
  todoCategorySchema as todoCategoryDtoSchema,
  todoCategorySummarySchema as todoCategorySummaryDtoSchema,
  todoCategoryWithCountSchema as todoCategoryWithCountDtoSchema,
} from '@aido/api/contracts/todo-category/v1';
import { ErrorCode, type ErrorCodeType } from '@aido/api/errors';
import { createApiError } from '@src/testing/api-error';
import { defineFixture } from '@src/testing/fixture';

import { todoCategoryWithCountSchema } from '../domains/todo-categories.model';
import { todoCategoryDeletionPreviewSchema } from '../domains/todo-category-deletion.model';
import { todoCategorySchema, todoCategorySummarySchema } from '../domains/todo-category.model';

// 카테고리 기본값은 여기 한 곳이다. 모델과 DTO fixture가 함께 쓴다
const TODO_CATEGORY = {
  id: 1,
  name: '기본',
  color: '#3B82F6',
  icon: null,
  sortOrder: 0,
} as const;

export const createTodoCategory = defineFixture(todoCategorySchema, TODO_CATEGORY);

export const createTodoCategorySummary = defineFixture(todoCategorySummarySchema, TODO_CATEGORY);

export const createTodoCategorySummaryDto = defineFixture(
  todoCategorySummaryDtoSchema,
  TODO_CATEGORY,
);

export const createTodoCategoryWithCount = defineFixture(todoCategoryWithCountSchema, {
  ...TODO_CATEGORY,
  todoCount: 0,
});

export const createTodoCategoryDeletionPreview = defineFixture(todoCategoryDeletionPreviewSchema, {
  todoCount: 12,
  completedTodoCount: 3,
  activeSeriesCount: 2,
  isLastCategory: false,
});

export const createTodoCategoryDeletionPreviewDto = defineFixture(
  todoCategoryDeletionPreviewDtoSchema,
  {
    categoryId: 3,
    todoCount: 12,
    completedTodoCount: 3,
    activeSeriesCount: 2,
    isLastCategory: false,
  },
);

const TODO_CATEGORY_DTO = {
  ...TODO_CATEGORY,
  userId: 'clz7x5p8k0010qz0z8z8z8z8z',
  createdAt: '2026-01-29T10:00:00.000Z',
  updatedAt: '2026-01-29T10:00:00.000Z',
};

export const createTodoCategoryDto = defineFixture(todoCategoryDtoSchema, TODO_CATEGORY_DTO);

export const createTodoCategoryWithCountDto = defineFixture(todoCategoryWithCountDtoSchema, {
  ...TODO_CATEGORY_DTO,
  todoCount: 5,
});

export const createTodoCategoryListDto = defineFixture(todoCategoryListResponseSchema, {
  items: [
    { ...TODO_CATEGORY_DTO, todoCount: 5 },
    { ...TODO_CATEGORY_DTO, id: 2, name: '업무', color: '#EF4444', sortOrder: 1, todoCount: 3 },
  ],
});

export function createTodoCategoryApiError({
  code = ErrorCode.TODO_CATEGORY_0851,
  message = '카테고리를 찾을 수 없어요',
  ...overrides
}: Partial<{ code: ErrorCodeType; message: string; status: number }> = {}) {
  return createApiError(code, { message, ...overrides });
}
