import { defineStoredValue, storedJsonSchema } from '@src/shared/storage/define-stored-value';

import { quickVoiceDraftSchema } from '../domains/quick-voice-draft.model';
import { storedPlanReviewDraftSchema } from './plan-review-form.schema';

const KEY_PREFIX = 'aido_quick_voice_draft_v1:';

export const quickVoiceDraftStoredValue = defineStoredValue({
  key: (accountId: string) => `${KEY_PREFIX}${encodeURIComponent(accountId)}`,
  area: 'account',
  // 나눈 카드를 읽지 못해도 들은 말은 살린다
  schema: storedJsonSchema(
    quickVoiceDraftSchema.extend({ plan: storedPlanReviewDraftSchema.nullable().catch(null) }),
  ),
  fallback: null,
});

/** 어느 계정의 것이든 빠른 말하기 기록의 키인지. 다른 계정이 들어올 때 남의 기록을 찾는다 */
export function isQuickVoiceDraftKey(key: string): boolean {
  return key.startsWith(KEY_PREFIX);
}
