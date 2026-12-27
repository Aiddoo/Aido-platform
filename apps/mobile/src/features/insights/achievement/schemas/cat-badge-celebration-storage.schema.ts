import { defineStoredValue, storedJsonSchema } from '@src/shared/storage/define-stored-value';
import { z } from 'zod';

import { catBadgeSchema } from '../domains/cat-badge.model';

/** 이미 알린 고양이. 로그아웃해도 다시 축하하지 않게 기기에 계정마다 둔다. null은 이 기기에서 아직 열지 않은 것이다 */
export const catBadgeCelebrationStoredValue = defineStoredValue({
  key: (accountId: string) => `aido_cat_badge_celebrated_v1:${accountId}`,
  schema: storedJsonSchema(z.array(catBadgeSchema.shape.id)),
  fallback: null,
});
