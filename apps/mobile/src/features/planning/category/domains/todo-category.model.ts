import { TODO_CATEGORY_ICONS, type TodoCategoryIcon } from '@aido/api/vocabulary';
import { isOptimisticId } from '@src/shared/domains/optimistic-id.model';
import { canReorderItems } from '@src/shared/domains/reorderable-list.model';
import { minBy } from 'es-toolkit';
import { z } from 'zod';

import { getSuggestedCategoryIcon } from './category-icon.model';

// 임시 행은 음수 id라 id를 양수로 막지 않는다
export const todoCategorySchema = z.object({
  id: z.int(),
  name: z.string(),
  color: z.string(),
  /** 사용자가 고른 그림. 아직 고르지 않았으면 null이다 */
  icon: z.enum(TODO_CATEGORY_ICONS).nullable(),
  sortOrder: z.int(),
});
export type TodoCategory = z.infer<typeof todoCategorySchema>;

// 할 일이 품는 카테고리. 순서는 카테고리 목록만 안다
export const todoCategorySummarySchema = todoCategorySchema.pick({
  id: true,
  name: true,
  color: true,
  icon: true,
});
type TodoCategorySummary = z.infer<typeof todoCategorySummarySchema>;

/** 이름 찾기. 이름 어디에든 들어 있으면 남기고 앞뒤 공백·대소문자는 가리지 않는다. 빈 검색어는 모두 남긴다 */
export function filterByName(category: TodoCategory, query: string): boolean {
  const keyword = query.trim().toLocaleLowerCase();
  return keyword === '' || category.name.toLocaleLowerCase().includes(keyword);
}

export const TodoCategoryPolicy = {
  // 아직 고르지 않은 카테고리는 이름에 어울리는 그림이다
  getIcon(category: TodoCategorySummary): TodoCategoryIcon {
    return category.icon ?? getSuggestedCategoryIcon(category.name);
  },

  // 목록에서 사라졌으면(삭제된 뒤) null
  findCategory<T extends TodoCategory>(categories: readonly T[], categoryId: number): T | null {
    return categories.find((category) => category.id === categoryId) ?? null;
  },

  // 요청한 카테고리가 아직 있으면 그것을, 없으면 첫 카테고리를 처음 선택값으로 쓴다
  findInitialCategoryId(
    categories: readonly TodoCategory[],
    requestedCategoryId: number | null,
  ): number | null {
    if (requestedCategoryId != null && this.findCategory(categories, requestedCategoryId) != null) {
      return requestedCategoryId;
    }

    return categories[0]?.id ?? null;
  },

  // 새 카테고리는 목록 맨 뒤에 붙는다. 서버가 순서를 줄 때까지 임시 행이 쓰는 값이다
  calculateNextSortOrder(categories: readonly TodoCategory[]): number {
    const last = categories.at(-1);
    return last == null ? 1 : last.sortOrder + 1;
  },

  findFirstInSortOrder<T extends TodoCategory>(categories: readonly T[]): T | null {
    return minBy(categories, (category) => category.sortOrder) ?? null;
  },

  // 서버처럼 앞뒤 공백만 빼고 비교해 대소문자가 다르면 다른 이름이다. 고치는 카테고리 자신과 저장 중인 임시 행은 겹치지 않는다
  isNameTaken(
    categories: readonly TodoCategory[],
    name: string,
    editingCategoryId: number | null,
  ): boolean {
    const comparableName = name.trim();
    return categories.some(
      (category) =>
        category.id !== editingCategoryId &&
        !this.isOptimisticCategory(category) &&
        category.name.trim() === comparableName,
    );
  },

  // 아직 쓰지 않은 첫 색. 모두 썼으면 처음 색부터 다시 쓴다
  getNewCategoryColor(
    categories: readonly TodoCategory[],
    palette: readonly [string, ...string[]],
  ): string {
    const usedColors = new Set(categories.map(({ color }) => color.toUpperCase()));
    return palette.find((color) => !usedColors.has(color.toUpperCase())) ?? palette[0];
  },

  // 바뀐 값이 없으면 요청을 보내지 않는다. 그림의 null은 고르지 않았다는 뜻이라 바뀐 값이 아니다
  hasChanges(
    category: TodoCategory,
    values: Pick<TodoCategory, 'name' | 'color' | 'icon'>,
  ): boolean {
    const hasNewIcon = values.icon != null && category.icon !== values.icon;
    return category.name !== values.name || category.color !== values.color || hasNewIcon;
  },

  // 임시 행은 행 버튼·옮길 곳·순서 바꾸기에서 뺀다
  isOptimisticCategory(category: TodoCategory): boolean {
    return isOptimisticId(category.id);
  },

  canReorder(categories: readonly TodoCategory[]): boolean {
    return canReorderItems(categories.length);
  },

  // 지우는 카테고리 자신과 서버 id가 없는 임시 행으로는 할 일을 옮길 수 없다
  isMoveTarget(category: TodoCategory, deletingCategory: TodoCategory): boolean {
    return category.id !== deletingCategory.id && !this.isOptimisticCategory(category);
  },

  /** 할 일을 옮길 곳. 고른 곳이 아직 옮길 수 있으면 그것을, 아니면 정렬 순서가 가장 앞인 카테고리를 쓴다 */
  findMoveTarget<T extends TodoCategory>(
    deletingCategory: TodoCategory,
    categories: readonly T[],
    pickedCategoryId: number | null,
  ): T | null {
    const moveTargets = categories.filter((target) => this.isMoveTarget(target, deletingCategory));
    const pickedMoveTarget =
      pickedCategoryId == null ? null : this.findCategory(moveTargets, pickedCategoryId);

    return pickedMoveTarget ?? this.findFirstInSortOrder(moveTargets);
  },
};
