import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useFormatRefillSentence } from '@src/features/billing/subscription/hooks/use-format-refill-sentence';
import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { getPremiumGateAnalyticsFeature } from '@src/features/billing/subscription/utils/subscription-analytics';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import { BottomSheet, Button, ButtonGroup } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useQuery } from '@tanstack/react-query';

import type { AiReadingReason } from '../domains/quick-voice.model';
import { QuickVoiceNote } from './quick-voice-note';

const GATE_ANALYTICS = {
  feature: getPremiumGateAnalyticsFeature('AI_PARSE'),
  surface: 'feed_voice',
} as const;

/** 이번 달 AI를 다 썼다. 언제 다시 차는지 알리고, 구독이 서버에 닿는 중이면 그 말로 바꾼다 */
export function QuotaUsedUpNote({ heardText }: { heardText: string }) {
  const { t } = useTranslation(['voice', 'subscription']);
  const { intlLocale } = useLocaleContext();
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());
  const isConfirmingPremium = useIsConfirmingPremium();
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();
  const limit = snapshot == null ? null : EntitlementPolicy.findLimit(snapshot, 'AI_PARSE');
  const description = isConfirmingPremium
    ? t('credit.confirming')
    : formatRefillSentence(snapshot, 'AI_PARSE', now);

  return (
    <QuickVoiceNote
      title={
        limit == null
          ? t('subscription:gate.aiParseTitle')
          : t('note.quotaUsedUp', { amount: formatCount(limit, intlLocale) })
      }
      heardText={heardText}
    >
      {description != null && <BottomSheet.Description>{description}</BottomSheet.Description>}
    </QuickVoiceNote>
  );
}

interface QuotaUsedUpNoteActionsProps {
  reason: AiReadingReason;
  onAddAsOne: () => void;
  onViewPremium: () => void;
}

/** 이미 프리미엄이면 구독을 권하지 않고, AI 없이 적는 길만 둔다 */
function QuotaUsedUpNoteActions({
  reason,
  onAddAsOne,
  onViewPremium,
}: QuotaUsedUpNoteActionsProps) {
  const { t } = useTranslation(['voice', 'subscription']);
  const { trackEvent } = useTrack();
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());
  const isConfirmingPremium = useIsConfirmingPremium();
  const canOfferPremium = snapshot == null || EntitlementPolicy.shouldOfferPremium(snapshot);
  const gateParams = { ...GATE_ANALYTICS, presentation: 'sheet' } as const;

  useTrackView(
    'premium_gate_shown',
    canOfferPremium ? { key: gateParams.feature, params: gateParams } : null,
  );

  const viewPremium = () => {
    trackEvent('premium_gate_cta_tapped', gateParams);
    trackEvent('limit_reached_cta_tapped', GATE_ANALYTICS);
    onViewPremium();
  };

  if (!canOfferPremium) {
    return <Button onPress={onAddAsOne}>{t(`actions.addAsOne.${reason}`)}</Button>;
  }
  return (
    <ButtonGroup
      primary={
        <Button isLoading={isConfirmingPremium} onPress={viewPremium}>
          {t('subscription:upsell.viewPremium')}
        </Button>
      }
      secondary={
        <Button variant="tertiary" onPress={onAddAsOne}>
          {t(`actions.addAsOne.${reason}`)}
        </Button>
      }
    />
  );
}
QuotaUsedUpNote.Actions = QuotaUsedUpNoteActions;
