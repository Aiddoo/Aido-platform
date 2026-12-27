import { useRouter } from 'expo-router';

import type { EntitlementFeature } from '../domains/feature-quota.model';
import { PurchaseOriginPolicy } from '../domains/purchase-origin.model';
import { useSubscriptionParams } from './use-subscription-params';

/** 결제하기 전에 막혔고 지금 돌아가 이어 할 수 있는 기능 */
export function useResumableFeature(): EntitlementFeature | null {
  const [{ feature }] = useSubscriptionParams();
  const router = useRouter();

  return PurchaseOriginPolicy.findResumableFeature({
    blockedFeature: feature ?? null,
    canReturn: router.canGoBack(),
  });
}
