import { useTrack } from '@src/shared/analytics';
import type {
  EntitlementGateSurface,
  PremiumGatePresentation,
} from '@src/shared/analytics/schemas/subscription-analytics-payload.schema';
import { type Href, useRouter } from 'expo-router';

import type { EntitlementFeature } from '../domains/feature-quota.model';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';

interface UseOpenPaywallOptions {
  surface: EntitlementGateSurface;
  /** 기본은 이미 열린 결제 안내를 또 쌓지 않는 이동이다 */
  onOpen?: (href: Href) => void;
}

type OpenPaywall = (feature: EntitlementFeature, presentation: PremiumGatePresentation) => void;

/** 막힌 기능을 달고 결제 안내를 연다. 어디서 어떤 모양으로 권해 눌렀는지 함께 남긴다 */
export function useOpenPaywall({ surface, onOpen }: UseOpenPaywallOptions): OpenPaywall {
  const { trackEvent } = useTrack();
  const router = useRouter();
  const open = onOpen ?? router.navigate;

  return (feature, presentation) => {
    trackEvent('premium_gate_cta_tapped', {
      feature: getPremiumGateAnalyticsFeature(feature),
      surface,
      presentation,
    });
    open({ pathname: '/paywall', params: { feature } });
  };
}
