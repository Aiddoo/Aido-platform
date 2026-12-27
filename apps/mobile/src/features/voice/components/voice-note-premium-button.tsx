import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { getPremiumGateAnalyticsFeature } from '@src/features/billing/subscription/utils/subscription-analytics';
import { useTrack } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import { Button } from '@src/shared/ui';
import { useRouter } from 'expo-router';

/** 한도를 이미 말한 쪽지에서 쓴다. 안내 시트를 또 띄우지 않고 구독 화면을 바로 연다 */
export function VoiceNotePremiumButton() {
  const { t } = useTranslation('subscription');
  const router = useRouter();
  const { trackEvent } = useTrack();
  const isConfirmingPremium = useIsConfirmingPremium();

  const openPaywall = useInlinePremiumGate('VOICE_NOTE', {
    surface: 'voice_note',
    onSubscribe: (href) => {
      trackEvent('limit_reached_cta_tapped', {
        feature: getPremiumGateAnalyticsFeature('VOICE_NOTE'),
        surface: 'voice_note',
      });
      router.push(href);
    },
  });

  return (
    <Button isLoading={isConfirmingPremium} onPress={openPaywall} testID="voice-note-premium">
      {t('upsell.viewPremium')}
    </Button>
  );
}
