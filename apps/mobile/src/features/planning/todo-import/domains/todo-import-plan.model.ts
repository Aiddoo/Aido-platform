import type { TodoCategory } from '@src/features/planning/category/domains/todo-category.model';
import {
  type TodoResourceLimits,
  TodoResourceLimitsPolicy,
} from '@src/features/planning/todo/domains/todo-resource-limits.model';
import { groupBy, sumBy, uniq } from 'es-toolkit';
import { z } from 'zod';

import {
  type TodoImportCollection,
  todoImportCollectionSchema,
} from './todo-import-collection.model';
import { createTodoImportPlacement, type TodoImportPlacement } from './todo-import-placement.model';
import {
  type TodoImportTarget,
  TodoImportTargetPolicy,
  todoImportTargetSchema,
} from './todo-import-target.model';

// single: 고른 캘린더를 모두 한 곳에 넣는다(기본), separate: 캘린더마다 넣을 곳을 고른다
const todoImportCategoryModeSchema = z.enum(['single', 'separate']);
export type TodoImportCategoryMode = z.infer<typeof todoImportCategoryModeSchema>;

// 무엇을 어디에 넣는지. 캘린더 단계를 넘길 때 고른 캘린더(일정 수 포함)를 collections에 고정한다
export const todoImportPlanSchema = z.object({
  collections: z.array(todoImportCollectionSchema),
  categoryMode: todoImportCategoryModeSchema,
  // 모두 넣을 곳. null은 아직 고르지 않아 기본 넣을 곳이고, 카테고리 단계를 넘길 때 고정한다
  singleTarget: todoImportTargetSchema.nullable(),
  // 캘린더마다 고른 곳. 없는 캘린더는 모두 넣을 곳이다. 한 곳에 넣는 동안에도 남겨 다시 나누면 돌아온다
  targets: z.record(z.string(), todoImportTargetSchema),
});
export type TodoImportPlan = z.infer<typeof todoImportPlanSchema>;

interface TodoImportDefaults {
  // 아직 고르지 않은 캘린더가 들어갈 곳
  defaultTarget: TodoImportTarget;
}

interface TodoImportAssignment {
  collection: TodoImportCollection;
  target: TodoImportTarget;
}

const MIN_SPLITTABLE_COLLECTION_COUNT = 2;

export const TodoImportPlanPolicy = {
  // 캘린더가 하나뿐이면 나눌 것이 없다
  canSplit(plan: TodoImportPlan): boolean {
    return MIN_SPLITTABLE_COLLECTION_COUNT <= plan.collections.length;
  },

  // 나눌 수 없으면 나눠 넣기를 골랐어도 한 곳에 넣는다
  getCategoryMode(plan: TodoImportPlan): TodoImportCategoryMode {
    return this.canSplit(plan) ? plan.categoryMode : 'single';
  },

  getDestination(plan: TodoImportPlan, defaultTarget: TodoImportTarget): TodoImportTarget {
    return plan.singleTarget ?? defaultTarget;
  },

  // 나눠 넣어도 고르지 않은 캘린더는 기본 넣을 곳이고, 넣을 곳이 없으면(defaultTarget도 null) 그 캘린더를 뺀다
  getAssignments(
    plan: TodoImportPlan,
    defaultTarget: TodoImportTarget | null,
  ): TodoImportAssignment[] {
    const destination = plan.singleTarget ?? defaultTarget;
    const isSeparate = this.getCategoryMode(plan) === 'separate';

    return plan.collections.flatMap((collection) => {
      const target = (isSeparate ? plan.targets[collection.collectionKey] : null) ?? destination;
      return target == null ? [] : [{ collection, target }];
    });
  },

  getTargetsByCollection(
    plan: TodoImportPlan,
    defaultTarget: TodoImportTarget,
  ): ReadonlyMap<string, TodoImportTarget> {
    return new Map(
      this.getAssignments(plan, defaultTarget).map(({ collection, target }) => [
        collection.collectionKey,
        target,
      ]),
    );
  },

  getChangedTargetCollectionKeys(
    plan: TodoImportPlan,
    next: TodoImportPlan,
    defaultTarget: TodoImportTarget,
  ): string[] {
    const nextTargets = this.getTargetsByCollection(next, defaultTarget);
    return this.getAssignments(plan, defaultTarget).flatMap(({ collection, target }) => {
      const { collectionKey } = collection;
      const nextTarget = nextTargets.get(collectionKey);
      return nextTarget != null && TodoImportTargetPolicy.isSameTarget(target, nextTarget)
        ? []
        : [collectionKey];
    });
  },

  // 캘린더 하나의 넣을 곳만 바꾼다. 다른 캘린더에 고른 곳은 그대로다
  withTarget(
    plan: TodoImportPlan,
    { collectionKey, target }: { collectionKey: string; target: TodoImportTarget },
  ): TodoImportPlan {
    return { ...plan, targets: { ...plan.targets, [collectionKey]: target } };
  },

  // 새 카테고리를 더 만들 수 있는지 셀 때 다른 캘린더가 가리키는 곳을 함께 센다
  getOtherTargets(
    plan: TodoImportPlan,
    { defaultTarget, collectionKey }: TodoImportDefaults & { collectionKey: string },
  ): TodoImportTarget[] {
    return this.getAssignments(plan, defaultTarget)
      .filter(({ collection }) => collection.collectionKey !== collectionKey)
      .map(({ target }) => target);
  },

  // 고른 카테고리를 그사이 삭제했다
  hasMissingCategory(
    plan: TodoImportPlan,
    { defaultTarget, categories }: TodoImportDefaults & { categories: readonly TodoCategory[] },
  ): boolean {
    const categoryIds = new Set(categories.map(({ id }) => id));
    return this.getAssignments(plan, defaultTarget).some(({ target }) =>
      TodoImportTargetPolicy.isMissingCategory(target, categoryIds),
    );
  },

  // 선택 순서와 중복은 한도에 영향이 없다. 새 카테고리는 공통 한도만 쓴다.
  getLimitCategoryIds(plan: TodoImportPlan, defaultTarget: TodoImportTarget): number[] {
    const ids = this.getAssignments(plan, defaultTarget)
      .map(({ target }) => TodoImportTargetPolicy.findLimitCategoryId(target))
      .filter((id) => id != null);
    return uniq(ids).sort((left, right) => left - right);
  },

  // 고른 곳마다 넣을 일정 수와 실제로 들어가는 수. 같은 곳을 고른 캘린더는 합쳐 세고 한도를 모르는 곳은 세지 않는다
  calculatePlacements(
    plan: TodoImportPlan,
    { defaultTarget, categoryLimits }: TodoImportDefaults & { categoryLimits: TodoResourceLimits },
  ): TodoImportPlacement[] {
    const assignments = this.getAssignments(plan, defaultTarget);

    const groups = groupBy(assignments, ({ target }) => TodoImportTargetPolicy.getIdentity(target));

    return Object.values(groups).flatMap((group) => {
      const [first] = group;
      if (first == null) {
        return [];
      }
      const { target } = first;
      const categoryId = TodoImportTargetPolicy.findLimitCategoryId(target);
      const categoryLimit = TodoResourceLimitsPolicy.findCategoryLimit(categoryLimits, categoryId);
      if (categoryLimit == null) {
        return [];
      }
      const importCount = sumBy(group, ({ collection }) => collection.itemCount);
      return [createTodoImportPlacement(target, importCount, categoryLimit)];
    });
  },
};
