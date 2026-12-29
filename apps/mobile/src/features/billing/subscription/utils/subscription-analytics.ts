import type { AppEventParams } from '@src/shared/analytics/schemas/analytics-event.schema';
import { PREMIUM_GATE_ANALYTICS_FEATURE } from '@src/shared/analytics/schemas/subscription-analytics-payload.schema';

import { type EntitlementFeature } from '../domains/feature-quota.model';
import type { SubscriptionFailure } from '../domains/subscription.error';

type PremiumGateAnalyticsFeature = AppEventParams<'premium_gate_shown'>['feature'];

export function getPremiumGateAnalyticsFeature(
  feature: EntitlementFeature,
): PremiumGateAnalyticsFeature {
  return PREMIUM_GATE_ANALYTICS_FEATURE[feature];
}

/** 문의로 안내한 결제 실패의 원인. 직접 취소·승인 대기는 실패가 아니라 null이다 */
type PurchaseFailedReason = AppEventParams<'purchase_failed'>['reason'];

const PURCHASE_FAILED_REASONS = {
  network: 'network',
  server: 'server',
  store: 'store_unavailable',
  purchaseFailed: 'store_error',
  restoreFailed: 'store_error',
  purchaseCancelled: null,
  paymentPending: null,
} as const satisfies Record<SubscriptionFailure, PurchaseFailedReason | null>;

export function toPurchaseFailedReason(cause: SubscriptionFailure): PurchaseFailedReason | null {
  return PURCHASE_FAILED_REASONS[cause];
}
