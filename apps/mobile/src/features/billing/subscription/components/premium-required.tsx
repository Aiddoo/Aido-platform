import type { PlanFlagFeatureKey } from '@aido/api/vocabulary';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { Result } from '@src/shared/ui';
import { type Href, useRouter } from 'expo-router';

import type { EntitlementGateSurface } from '../constants/subscription.events';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';
import { getGateTitleKey, getLockedDescriptionKey } from '../utils/upsell.view-model';
import { PremiumFeatureIcon } from './premium-feature-icon';

interface PremiumRequiredProps {
  feature: PlanFlagFeatureKey;
  surface: EntitlementGateSurface;
  /** 기본은 페이월을 위에 연다. 시트 안에서는 먼저 닫고 받은 href로 간다 */
  onSubscribe?: (href: Href) => void;
}

/** 링크·알림으로 바로 연 프리미엄 화면을 무료 요금제에서 볼 때 내용 자리에 그리는 안내 */
export function PremiumRequired({ feature, surface, onSubscribe }: PremiumRequiredProps) {
  const { t } = useTranslation('subscription');
  const { trackEvent } = useTrack();
  const router = useRouter();
  const gateParams = {
    feature: getPremiumGateAnalyticsFeature(feature),
    surface,
    presentation: 'inline',
  } as const;

  useTrackView('premium_gate_shown', { key: gateParams.feature, params: gateParams });

  // 결제 화면을 한 번 여는 누름은 지표도 한 번만 남긴다
  const handlePress = useSingleTap(() => {
    trackEvent('premium_gate_cta_tapped', gateParams);
    const paywallHref = { pathname: '/paywall', params: { feature } } as const;
    if (onSubscribe == null) {
      router.push(paywallHref);
      return;
    }
    onSubscribe(paywallHref);
  });

  return (
    <Result
      testID="premium-required"
      icon={<PremiumFeatureIcon feature={feature} size="large" />}
      title={t(getGateTitleKey(feature))}
      description={t(getLockedDescriptionKey(feature))}
      button={
        <Result.Button color="primary" testID="premium-required-cta" onPress={handlePress}>
          {t('upsell.viewPremium')}
        </Result.Button>
      }
    />
  );
}
