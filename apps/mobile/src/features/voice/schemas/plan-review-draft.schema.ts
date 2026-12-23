import { createDraftKey } from '@src/shared/draft/draft.model';

import { storedPlanReviewDraftSchema } from './plan-review-form.schema';

/** 고르는 중인 계획을 기기에 남기는 초안 키. */
export function createPlanReviewDraftKey({
  userId,
  target,
}: {
  userId: string;
  target: readonly (string | number)[];
}) {
  return createDraftKey({
    ownerId: userId,
    scope: 'memo-plan',
    target,
    schema: storedPlanReviewDraftSchema,
  });
}
