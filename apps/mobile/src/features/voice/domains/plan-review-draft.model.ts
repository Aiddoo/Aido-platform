import type { DateKey } from '@src/shared/date/date-key';
import { z } from 'zod';

import {
  type PlannedAction,
  PlannedActionPolicy,
  plannedActionSchema,
  plannedMemoSchema,
  plannedTodoSchema,
} from './planned-action.model';
import { type PlanSelection, type VoicePlan, VoicePlanPolicy } from './voice-plan.model';

const selectedField = { isSelected: z.boolean() };

export const selectablePlannedTodoSchema = plannedTodoSchema.safeExtend(selectedField);

const selectablePlannedActionSchema = z.discriminatedUnion('type', [
  selectablePlannedTodoSchema,
  plannedMemoSchema.extend(selectedField),
]);
export type SelectablePlannedAction = z.infer<typeof selectablePlannedActionSchema>;

// 고르는 중인 카드와 서버가 빼고 준 할 일 수. 녹음 초안이 이 모양(`form` 포함) 그대로 기기에 남는다
export const planReviewDraftSchema = z.object({
  omittedTodoCount: z.int().nonnegative(),
  form: z.object({ actions: z.array(selectablePlannedActionSchema) }),
});
export type PlanReviewDraft = z.infer<typeof planReviewDraftSchema>;

/** 서버가 준 계획으로 고르기를 시작한다. 이미 있는 할 일만 꺼 둔다 */
export function createPlanReviewDraft(plan: VoicePlan): PlanReviewDraft {
  const selection = VoicePlanPolicy.getDefaultSelection(plan);

  return {
    omittedTodoCount: plan.omittedTodoCount,
    form: {
      actions: plan.actions.map((action) => ({
        ...action,
        isSelected: selection[action.actionId] === true,
      })),
    },
  };
}

/** 기기에 남긴 초안의 카드로 저장에 쓸 계획을 다시 만든다. 어느 화면의 계획인지는 부르는 쪽이 안다 */
export function createDraftVoicePlan(
  { planId, source }: Pick<VoicePlan, 'planId' | 'source'>,
  draft: PlanReviewDraft,
): VoicePlan {
  return {
    planId,
    source,
    actions: PlanReviewDraftPolicy.getPlannedActions(draft.form.actions),
    omittedTodoCount: draft.omittedTodoCount,
  };
}

export const PlanReviewDraftPolicy = {
  /** 메모 카드뿐이면 할 일 하나로 읽으므로 하나로 센다 */
  getTodoCount(draft: PlanReviewDraft): number {
    const todoCount = draft.form.actions.filter((action) =>
      PlannedActionPolicy.isTodoAction(action),
    ).length;
    return todoCount === 0 && this.hasMemo(draft) ? 1 : todoCount;
  },

  hasMemo(draft: PlanReviewDraft): boolean {
    return draft.form.actions.some((action) => !PlannedActionPolicy.isTodoAction(action));
  },

  /** 메모 카드는 빼고, 메모 카드뿐이면 말한 것이 사라지지 않게 할 일 하나로 바꾼다 */
  withoutMemos(draft: PlanReviewDraft, startDate: DateKey): PlanReviewDraft {
    const todos = draft.form.actions.filter(({ type }) => type === 'create-todo');
    const [memo] = draft.form.actions;
    const actions =
      todos.length === 0 && memo != null
        ? [{ ...PlannedActionPolicy.toTodo(memo, startDate), isSelected: true }]
        : todos;
    return { ...draft, form: { actions } };
  },

  /** 지난 날짜가 된 할 일은 날짜를 그대로 두고 꺼 둔다. 되풀이하는 할 일은 앞으로도 남아 있다 */
  withPastTodosDeselected(draft: PlanReviewDraft, today: DateKey): PlanReviewDraft {
    const isPast = (action: SelectablePlannedAction) =>
      action.type === 'create-todo' &&
      action.repeat == null &&
      (action.endDate ?? action.startDate) < today;
    return {
      ...draft,
      form: {
        actions: draft.form.actions.map((action) =>
          isPast(action) ? { ...action, isSelected: false } : action,
        ),
      },
    };
  },

  /** 지워진 카테고리는 비워 기본 카테고리에 넣는다 */
  withKnownCategories(draft: PlanReviewDraft, categoryIds: readonly number[]): PlanReviewDraft {
    return {
      ...draft,
      form: {
        actions: draft.form.actions.map((action) =>
          action.type === 'create-todo' &&
          PlannedActionPolicy.isCategoryMissing(action, categoryIds)
            ? { ...action, categoryId: null }
            : action,
        ),
      },
    };
  },

  getPlannedActions(actions: readonly SelectablePlannedAction[]): PlannedAction[] {
    return actions.map(({ isSelected: _isSelected, ...action }) =>
      plannedActionSchema.parse(action),
    );
  },

  getSelection(actions: readonly SelectablePlannedAction[]): PlanSelection {
    return Object.fromEntries(actions.map((action) => [action.actionId, action.isSelected]));
  },
};
