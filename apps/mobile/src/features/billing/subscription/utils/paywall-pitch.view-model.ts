import type { Instant } from '@src/shared/date/instant';

import { EntitlementPolicy, type EntitlementSnapshot } from '../domains/entitlement.model';
import type { EntitlementFeature } from '../domains/feature-quota.model';
import {
  type BenefitQuotaLabel,
  getBenefitQuotaLabel,
  getPerUseMinutes,
} from './plan-benefit.view-model';

export interface PaywallPitch {
  /** 무엇에 막혀 왔는지. 막히지 않은 기능이면 null이다 */
  reason: { type: 'blocked' } | { type: 'perUseLimit'; minutes: number } | null;
  quota:
    | BenefitQuotaLabel
    | { type: 'firstReport' }
    | { type: 'perUse'; freeMinutes: number; premiumMinutes: number };
}

/** AI 리포트는 무료에도 첫 한 번이 있지만 서버의 요금제 값에는 켬과 끔만 있다 */
function getPitchQuota(
  snapshot: EntitlementSnapshot,
  feature: EntitlementFeature,
): PaywallPitch['quota'] {
  const label = getBenefitQuotaLabel(snapshot, feature);
  return feature === 'AI_REPORT' && label.type === 'premiumOnly' ? { type: 'firstReport' } : label;
}

/** 결제 안내 첫 장이 할 말. 횟수가 남았는데 녹음에서 막혔으면 횟수가 아니라 한 번 길이로 말한다 */
export function getPaywallPitch(
  snapshot: EntitlementSnapshot,
  feature: EntitlementFeature,
  now: Instant,
): PaywallPitch {
  const quota = getPitchQuota(snapshot, feature);
  // 보상 기간에 요금제를 보러 온 사람은 막힌 것이 없다
  if (EntitlementPolicy.hasFullAccess(snapshot)) {
    return { reason: null, quota };
  }
  if (EntitlementPolicy.getAccessDecision(snapshot, feature, now) !== 'allow') {
    return { reason: { type: 'blocked' }, quota };
  }
  // 기간 기능은 한도에 닿지 않고 더 먼 기간만 막힌다
  if (feature === 'CALENDAR_IMPORT') {
    return { reason: { type: 'blocked' }, quota };
  }
  const { free: freeMinutes, premium: premiumMinutes } = getPerUseMinutes(snapshot, feature);
  if (freeMinutes == null || premiumMinutes == null) {
    return { reason: null, quota };
  }
  return {
    reason: { type: 'perUseLimit', minutes: freeMinutes },
    quota: { type: 'perUse', freeMinutes, premiumMinutes },
  };
}
