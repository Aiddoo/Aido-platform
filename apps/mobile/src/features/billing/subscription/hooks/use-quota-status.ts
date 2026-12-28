import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useQuery } from '@tanstack/react-query';

import {
  type EntitlementFeature,
  FeatureQuotaPolicy,
  type QuotaStatus,
} from '../domains/feature-quota.model';
import { selectFeatureQuota, useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';

/** 분 시계로 일·월 경계를 넘은 스냅샷을 걸러낸다. */
export function useQuotaStatus(feature: EntitlementFeature) {
  const { data: quota, isPending } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectFeatureQuota(feature),
  });
  const now = useMinuteNow();
  const status: QuotaStatus =
    quota == null ? { type: 'untracked' } : FeatureQuotaPolicy.getStatus(quota, now);

  return { status, isPending, maxSeconds: quota?.perUse?.maxSeconds ?? null };
}
