import { getPremiumGateAnalyticsFeature } from '@src/features/billing/subscription/utils/subscription-analytics';
import { useTrack } from '@src/shared/analytics';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useRouter } from 'expo-router';

/** 한도를 이미 말한 쪽지의 "프리미엄 보기". 안내 시트를 또 띄우지 않고 바로 연다 */
export function useOpenVoiceNotePaywall(): () => void {
  const router = useRouter();
  const { trackEvent } = useTrack();

  return useSingleTap(() => {
    trackEvent('limit_reached_cta_tapped', {
      feature: getPremiumGateAnalyticsFeature('VOICE_NOTE'),
      surface: 'voice_note',
    });
    router.push({ pathname: '/paywall', params: { feature: 'VOICE_NOTE' } });
  });
}
