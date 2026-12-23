import { z } from 'zod';

import {
  type PlanReviewDraft,
  planReviewDraftSchema,
  selectablePlannedTodoSchema,
} from '../domains/plan-review-draft.model';

export type PlanTodoFormValues = z.infer<typeof selectablePlannedTodoSchema>;

export const planReviewFormSchema = planReviewDraftSchema.shape.form;

export type PlanReviewFormValues = z.infer<typeof planReviewFormSchema>;

const planActionFormSchema = planReviewFormSchema.shape.actions.element;

export const planTodoEditFormSchema = z.object({ todo: selectablePlannedTodoSchema });

// 읽지 못한 카드가 있어도 나머지는 살리고 못 살린 수를 omittedTodoCount에 더해 화면이 알리게 한다
export const storedPlanReviewDraftSchema: z.ZodType<PlanReviewDraft> = z
  .object({
    omittedTodoCount: z.int().nonnegative(),
    form: z.object({ actions: z.array(z.unknown()) }),
  })
  .transform(({ omittedTodoCount, form }) => {
    const parsed = form.actions.map((action) => planActionFormSchema.safeParse(action));
    const actions = parsed.flatMap((result) => (result.success ? [result.data] : []));
    return {
      omittedTodoCount: omittedTodoCount + parsed.length - actions.length,
      form: { actions },
    };
  });
