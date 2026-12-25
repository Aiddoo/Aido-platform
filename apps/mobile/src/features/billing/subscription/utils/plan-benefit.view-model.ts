import { SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';

import {
  type EntitlementSnapshot,
  EntitlementPolicy,
  type PlanValue,
} from '../domains/entitlement.model';
import { type EntitlementFeature } from '../domains/feature-quota.model';

/** 숫자는 모두 서버 요금제 값이다. null은 무제한이고 화면은 "무제한"으로 쓴다 */
function toMinutes(seconds: number | null): number | null {
  return seconds == null ? null : seconds / SECONDS_PER_MINUTE;
}

/** 한 번에 쓸 수 있는 길이(분). 길이 제한이 없는 기능은 null이다 */
export function getPerUseMinutes(snapshot: EntitlementSnapshot, feature: EntitlementFeature) {
  return {
    free: toMinutes(EntitlementPolicy.findPlanMaxSeconds(snapshot, feature, 'free')),
    premium: toMinutes(EntitlementPolicy.findPlanMaxSeconds(snapshot, feature, 'premium')),
  } as const;
}

/** 혜택 이름에 넣는 프리미엄 숫자 */
export function getPremiumBenefitAmounts(snapshot: EntitlementSnapshot) {
  return {
    voiceNote: EntitlementPolicy.findPlanLimit(snapshot, 'VOICE_NOTE', 'premium'),
    voiceNoteMinutes: getPerUseMinutes(snapshot, 'VOICE_NOTE').premium,
    category: EntitlementPolicy.findPlanLimit(snapshot, 'TODO_CATEGORY', 'premium'),
  } as const;
}

export type BenefitQuotaLabel =
  | { type: 'premiumOnly' }
  | { type: 'upgrade'; free: PlanValue; premium: PlanValue };

export function getBenefitQuotaLabel(
  snapshot: EntitlementSnapshot,
  feature: EntitlementFeature,
): BenefitQuotaLabel {
  const { free, premium } = EntitlementPolicy.getPlanFeatureComparison(snapshot, feature);
  return free.type === 'excluded' ? { type: 'premiumOnly' } : { type: 'upgrade', free, premium };
}
