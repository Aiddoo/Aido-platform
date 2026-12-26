import { instantSchema } from '@src/shared/date/instant';
import { defineStoredValue, storedJsonSchema } from '@src/shared/storage/define-stored-value';

import { marketingPushPromptStateSchema } from '../domains/marketing-push-prompt.model';

/** 혜택·소식 알림 제안을 닫은 시각. 시각으로 읽을 수 없는 값은 null로 바꿔 다시 제안하게 한다 */
export const marketingPushPromptStoredValue = defineStoredValue({
  key: (accountId: string) => `aido_notification_marketing_push_prompt_v1:${accountId}`,
  schema: storedJsonSchema(
    marketingPushPromptStateSchema.extend({ dismissedAt: instantSchema.nullable().catch(null) }),
  ),
  fallback: { dismissedAt: null },
});
