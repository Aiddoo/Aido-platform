import type { PlanFlagFeatureKey } from '@aido/api/vocabulary';
import type { EntitlementGateSurface } from '@src/shared/analytics/schemas/subscription-analytics-payload.schema';
import { useTranslation } from '@src/shared/i18n';
import { Result, type ResultProps } from '@src/shared/ui';
import type { Href } from 'expo-router';

import { useInlinePremiumGate } from '../hooks/use-inline-premium-gate';
import { getGateTitleKey, getLockedDescriptionKey } from '../utils/upsell.view-model';
import { PremiumFeatureIcon } from './premium-feature-icon';

interface PremiumRequiredProps extends Pick<ResultProps, 'placement'> {
  feature: PlanFlagFeatureKey;
  surface: EntitlementGateSurface;
  /** 기본은 페이월을 위에 연다. 시트 안에서는 먼저 닫고 받은 href로 간다 */
  onSubscribe?: (href: Href) => void;
}

/** 링크·알림으로 바로 연 프리미엄 화면을 무료 요금제에서 볼 때 내용 자리에 그리는 안내 */
export function PremiumRequired({
  feature,
  surface,
  placement,
  onSubscribe,
}: PremiumRequiredProps) {
  const { t } = useTranslation('subscription');
  const handlePress = useInlinePremiumGate(feature, { surface, onSubscribe });

  return (
    <Result
      testID="premium-required"
      icon={<PremiumFeatureIcon feature={feature} />}
      placement={placement}
      title={t(getGateTitleKey(feature))}
      description={t(getLockedDescriptionKey(feature))}
      button={
        <Result.Button testID="premium-required-cta" onPress={handlePress}>
          {t('upsell.viewPremium')}
        </Result.Button>
      }
    />
  );
}
