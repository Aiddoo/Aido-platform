import { useTrackView } from '@src/shared/analytics';
import type { EntitlementGateSurface } from '@src/shared/analytics/schemas/subscription-analytics-payload.schema';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { type Href, useRouter } from 'expo-router';

import type { EntitlementFeature } from '../domains/feature-quota.model';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';
import { useOpenPaywall } from './use-open-paywall';

interface UseInlinePremiumGateOptions {
  surface: EntitlementGateSurface;
  /** 기본은 결제 안내를 위에 연다. 시트 안에서는 먼저 닫고 받은 href로 간다 */
  onSubscribe?: (href: Href) => void;
}

/** 화면 안에 늘 보이는 프리미엄 안내의 노출을 세고, 돌려준 함수로 결제 안내를 연다 */
export function useInlinePremiumGate(
  feature: EntitlementFeature,
  { surface, onSubscribe }: UseInlinePremiumGateOptions,
): () => void {
  const router = useRouter();
  const openPaywall = useOpenPaywall({ surface, onOpen: onSubscribe ?? router.push });
  const analyticsFeature = getPremiumGateAnalyticsFeature(feature);

  useTrackView({
    key: analyticsFeature,
    event: ['premium_gate_shown', { feature: analyticsFeature, surface, presentation: 'inline' }],
  });

  // 결제 화면을 한 번 여는 누름은 지표도 한 번만 남긴다
  return useNavigationTap(() => openPaywall(feature, 'inline'));
}
