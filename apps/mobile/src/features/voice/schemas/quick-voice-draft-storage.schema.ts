import {
  accountStorageScope,
  defineStoredValue,
  storedJsonSchema,
} from '@src/shared/storage/define-stored-value';

import { quickVoiceDraftSchema } from '../domains/quick-voice-draft.model';
import { storedPlanReviewDraftSchema } from './plan-review-draft.schema';

export const quickVoiceDraftStoredValue = defineStoredValue({
  ...accountStorageScope('aido_quick_voice_draft_v1'),
  // 나눈 카드를 읽지 못해도 들은 말은 살린다
  schema: storedJsonSchema(
    quickVoiceDraftSchema.extend({ plan: storedPlanReviewDraftSchema.nullable().catch(null) }),
  ),
  fallback: null,
});
