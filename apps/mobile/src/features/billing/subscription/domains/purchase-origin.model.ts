import { z } from 'zod';

import { type EntitlementFeature, entitlementFeatureSchema } from './feature-quota.model';

export const purchaseOriginSchema = z.object({
  /** 이 기능이 막혀서 결제하러 왔다. 둘러보다 왔으면 null이다 */
  blockedFeature: entitlementFeatureSchema.nullable(),
  /** 막혔던 일이 그대로 남아 있어 이어 할 수 있는지. 링크로 바로 왔으면 이어 할 일이 없다 */
  canReturn: z.boolean(),
});
export type PurchaseOrigin = z.infer<typeof purchaseOriginSchema>;

export const PurchaseOriginPolicy = {
  /** 결제한 뒤 이어서 할 기능. 없으면 null이다 */
  findResumableFeature(origin: PurchaseOrigin): EntitlementFeature | null {
    return origin.canReturn ? origin.blockedFeature : null;
  },
};
