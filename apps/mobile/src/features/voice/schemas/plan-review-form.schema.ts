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

/** 하위 할 일은 쓰는 동안 빈 줄이 섞여 카드와 따로 두고, 확인할 때 빈 줄을 버리고 담는다 */
export const planTodoEditFormSchema = z.object({
  todo: selectablePlannedTodoSchema,
  subTodoTitles: z.array(z.string()),
});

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
