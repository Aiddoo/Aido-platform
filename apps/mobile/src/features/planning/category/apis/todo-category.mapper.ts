import type {
  CategoryDeletionResult as CategoryDeletionResultDto,
  TodoCategory as TodoCategoryDto,
  TodoCategoryDeletionPreview as TodoCategoryDeletionPreviewDto,
  TodoCategoryWithCount as TodoCategoryWithCountDto,
} from '@aido/api/contracts/todo-category/v1';
import { pick } from 'es-toolkit';

import type { TodoCategoryWithCount } from '../domains/todo-categories.model';
import type {
  TodoCategoryDeletionPlan,
  TodoCategoryDeletionPreview,
  TodoCategoryDeletionResult,
} from '../domains/todo-category-deletion.model';
import type { TodoCategory } from '../domains/todo-category.model';
import type { TodoCategoryFormValues } from '../schemas/todo-category-form.schema';
import type {
  TodoCategoryChange,
  TodoCategoryRemoval,
} from '../schemas/todo-category-request.schema';

export function toTodoCategoryWithCount(dto: TodoCategoryWithCountDto): TodoCategoryWithCount {
  return {
    id: dto.id,
    name: dto.name,
    color: dto.color,
    icon: dto.icon,
    sortOrder: dto.sortOrder,
    todoCount: dto.todoCount,
  };
}

export function toTodoCategoryWithCounts(
  dtos: TodoCategoryWithCountDto[],
): TodoCategoryWithCount[] {
  return dtos.map(toTodoCategoryWithCount);
}

export function toTodoCategory(dto: TodoCategoryDto): TodoCategory {
  return {
    id: dto.id,
    name: dto.name,
    color: dto.color,
    icon: dto.icon,
    sortOrder: dto.sortOrder,
  };
}

export function toTodoCategoryDeletionPreview(
  dto: TodoCategoryDeletionPreviewDto,
): TodoCategoryDeletionPreview {
  return pick(dto, ['todoCount', 'completedTodoCount', 'activeSeriesCount', 'isLastCategory']);
}

export function toTodoCategoryDeletionResult(
  dto: CategoryDeletionResultDto,
): TodoCategoryDeletionResult {
  return pick(dto, ['todoHandling', 'todoCount', 'moveToCategoryId']);
}

export function toTodoCategoryFormValues(category: TodoCategory): TodoCategoryFormValues {
  return pick(category, ['name', 'color', 'icon']);
}

/** 고르지 않은 그림(null)은 보내지 않는다. 이 앱이 모르는 새 그림을 이름만 바꿔도 지우는 일을 막는다 */
export function toTodoCategoryChange({
  icon,
  ...fields
}: TodoCategoryFormValues): TodoCategoryChange {
  return { ...fields, ...(icon != null && { icon }) };
}

/** 처리 방식을 생략하면 서버는 출시 앱의 규칙(할 일이 있으면 옮길 곳 필수)으로 지운다 */
export function toTodoCategoryRemoval({
  todoHandling,
  moveToCategoryId,
}: TodoCategoryDeletionPlan): TodoCategoryRemoval {
  return {
    ...(todoHandling != null && { todoHandling }),
    ...(moveToCategoryId != null && { moveToCategoryId }),
  };
}
