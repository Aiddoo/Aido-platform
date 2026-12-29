import { z } from 'zod';

import {
  planReviewDraftSchema,
  savedPlanActionSchema,
  selectablePlannedTodoSchema,
} from '../domains/plan-review-draft.model';

// 화면에서 서버가 생략한 할 일과 복원하지 못한 카드를 합쳐 알린다
function createStoredDraftSchema<TAction>(actionSchema: z.ZodType<TAction>) {
  return planReviewDraftSchema
    .extend({
      form: z.object({ actions: z.array(actionSchema.nullable().catch(null)) }),
    })
    .transform(({ omittedTodoCount, form }) => {
      const actions = form.actions.filter((action) => action != null);
      const unreadableCount = form.actions.length - actions.length;
      return {
        omittedTodoCount: omittedTodoCount + unreadableCount,
        form: { actions },
      };
    });
}

export const storedPlanReviewDraftSchema = createStoredDraftSchema(selectablePlannedTodoSchema);

export const savedVoiceNotePlanDraftSchema = createStoredDraftSchema(savedPlanActionSchema);
