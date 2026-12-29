import { z } from 'zod';

import {
  planReviewDraftSchema,
  type SelectablePlannedTodo,
  selectablePlannedTodoSchema,
} from '../domains/plan-review-draft.model';

export type PlanTodoFormValues = SelectablePlannedTodo;

export const planReviewFormSchema = planReviewDraftSchema.shape.form;

export type PlanReviewFormValues = z.infer<typeof planReviewFormSchema>;

/** 하위 할 일은 쓰는 동안 빈 줄이 섞여 카드와 따로 두고, 확인할 때 빈 줄을 버리고 담는다 */
export const planTodoEditFormSchema = z.object({
  todo: selectablePlannedTodoSchema,
  subTodoTitles: z.array(z.string()),
});
