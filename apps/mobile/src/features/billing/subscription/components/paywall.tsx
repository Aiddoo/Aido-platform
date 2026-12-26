import { useTrackView } from '@src/shared/analytics';
import { getLegalUrl } from '@src/shared/constants/legal-urls';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { Trans, useTranslation } from '@src/shared/i18n';
import { useLanguage } from '@src/shared/providers/language-provider';
import {
  H3,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { match, P } from 'ts-pattern';

import type { EntitlementSnapshot } from '../domains/entitlement.model';
import type { EntitlementFeature } from '../domains/feature-quota.model';
import { useFormatPlanAmount } from '../hooks/use-format-plan-amount';
import { useFormatPlanValue } from '../hooks/use-format-plan-value';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useSubscriptionParams } from '../hooks/use-subscription-params';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getPaywallPitch, type PaywallPitch } from '../utils/paywall-pitch.view-model';
import { getPremiumBenefitAmounts } from '../utils/plan-benefit.view-model';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';
import {
  findSubscriptionStore,
  type RenewalNoticeStore,
} from '../utils/subscription-store.view-model';
import { getGateTitleKey } from '../utils/upsell.view-model';
import { PremiumScene } from './premium-scene';

/** 막힌 일 없이 열면 가장 많이 쓰는 기능을 보여 준다 */
const DEFAULT_PITCH_FEATURE = 'AI_PARSE' satisfies EntitlementFeature;

const RENEWAL_NOTICE_KEYS = {
  appStore: 'paywall.renewalNotice.appStore',
  googlePlay: 'paywall.renewalNotice.googlePlay',
} as const satisfies Record<RenewalNoticeStore, string>;

/** 결제 안내 첫 장. 막힌 까닭, 무엇이 되는지, 쓰는 모습 하나, 무료와 프리미엄의 차이 순서다 */
export function Paywall() {
  const [{ feature: blockedFeature }] = useSubscriptionParams();
  const feature = blockedFeature ?? DEFAULT_PITCH_FEATURE;
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const now = useMinuteNow();
  const formatBenefitTitle = useFormatBenefitTitle();
  const formatRefillSentence = useFormatRefillSentence();
  const pitch = getPaywallPitch(entitlements, feature, now);
  // 둘러보러 왔으면 그 기능을 다 썼어도 막혀서 온 것처럼 말하지 않는다
  const reason = blockedFeature == null ? null : pitch.reason;
  const refill =
    reason?.type === 'blocked' ? formatRefillSentence(entitlements, feature, now) : null;
  const analyticsFeature = getPremiumGateAnalyticsFeature(feature);

  // 한 장면만 보여 주므로 순서는 늘 1이다. 이벤트 칸은 지금까지의 집계와 이어지게 둔다
  useTrackView('paywall_benefit_viewed', {
    key: analyticsFeature,
    params: { feature: analyticsFeature, index: 1 },
  });

  return (
    <VStack gap={16}>
      <VStack gap={4} align="center">
        <PitchReason feature={feature} reason={reason} />
        <H3 align="center" textBreakStrategy="highQuality">
          {formatBenefitTitle(entitlements, feature)}
        </H3>
      </VStack>

      <PremiumScene feature={feature} />

      <VStack gap={2} align="center">
        <PitchQuota quota={pitch.quota} />
        {refill != null && (
          <Text size="b4" color="muted" align="center">
            {refill}
          </Text>
        )}
      </VStack>
    </VStack>
  );
}

/** 예시 장면은 서버 값이 없어 바로 보이고, 숫자가 드는 글만 자리를 잡는다 */
function PaywallLoading() {
  const [{ feature }] = useSubscriptionParams();

  return (
    <VStack gap={16} accessibilityState={{ busy: true }}>
      <VStack gap={4} align="center">
        <TextSkeleton size="b3" className="w-40" />
        <TextSkeleton size="t2" className="w-56" />
      </VStack>

      <PremiumScene feature={feature ?? DEFAULT_PITCH_FEATURE} />

      <VStack align="center">
        <TextSkeleton size="b2" className="w-48" />
      </VStack>
    </VStack>
  );
}
Paywall.Loading = PaywallLoading;

function PaywallError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
Paywall.Error = PaywallError;

function PaywallRenewalNotice() {
  const { t } = useTranslation('subscription');
  const store = findSubscriptionStore(process.env.EXPO_OS);

  if (store == null) {
    return null;
  }

  return (
    <Text size="e2" color="muted" align="center">
      {t(RENEWAL_NOTICE_KEYS[store])}
    </Text>
  );
}
Paywall.RenewalNotice = PaywallRenewalNotice;

function PaywallTerms() {
  const { t } = useTranslation('subscription');
  const openUrl = useOpenInAppBrowser();
  const { resolvedLanguage } = useLanguage();

  return (
    <Text size="e2" color="muted" align="center">
      <Trans
        t={t}
        i18nKey="paywall.terms"
        components={{
          terms: (
            <Text
              size="e2"
              color="muted"
              underline
              onPress={() => openUrl(getLegalUrl('terms', resolvedLanguage))}
            />
          ),
          privacy: (
            <Text
              size="e2"
              color="muted"
              underline
              onPress={() => openUrl(getLegalUrl('privacy', resolvedLanguage))}
            />
          ),
        }}
      />
    </Text>
  );
}
Paywall.Terms = PaywallTerms;

interface PitchReasonProps {
  feature: EntitlementFeature;
  reason: PaywallPitch['reason'];
}

function PitchReason({ feature, reason }: PitchReasonProps) {
  const { t } = useTranslation('subscription');
  const formatAmount = useFormatPlanAmount();

  return (
    <Text
      size="b3"
      weight="bold"
      color="accent"
      align="center"
      textBreakStrategy="highQuality"
      testID={reason == null ? undefined : 'paywall-blocked-feature'}
    >
      {match(reason)
        .with(P.nullish, () => t('paywall.title'))
        .with({ type: 'blocked' }, () => t(getGateTitleKey(feature)))
        .with({ type: 'perUseLimit' }, ({ minutes }) =>
          t('paywall.perUseLimit', { amount: formatAmount(minutes) }),
        )
        .exhaustive()}
    </Text>
  );
}

function PitchQuota({ quota }: { quota: PaywallPitch['quota'] }) {
  const { t } = useTranslation('subscription');
  const formatAmount = useFormatPlanAmount();
  const formatPlanValue = useFormatPlanValue();

  return (
    <Text size="b2" weight="bold" align="center" className="tabular-nums">
      {match(quota)
        .with({ type: 'premiumOnly' }, () => t('paywall.premiumOnly'))
        .with({ type: 'firstReport' }, () =>
          t('paywall.benefitQuota', {
            free: t('paywall.firstReportOnly'),
            premium: t('paywall.everyReport'),
          }),
        )
        .with({ type: 'upgrade' }, ({ free, premium }) =>
          t('paywall.benefitQuota', {
            free: formatPlanValue(free),
            premium: formatPlanValue(premium),
          }),
        )
        .with({ type: 'perUse' }, ({ freeMinutes, premiumMinutes }) =>
          t('paywall.benefitQuota', {
            free: t('upsell.amount.minutes', { amount: formatAmount(freeMinutes) }),
            premium: t('upsell.amount.minutes', { amount: formatAmount(premiumMinutes) }),
          }),
        )
        .exhaustive()}
    </Text>
  );
}

/** 기능 하나의 혜택 제목. 숫자는 서버의 프리미엄 요금제 값이다 */
function useFormatBenefitTitle() {
  const { t } = useTranslation('subscription');
  const formatAmount = useFormatPlanAmount();

  return (entitlements: EntitlementSnapshot, feature: EntitlementFeature) => {
    const premium = getPremiumBenefitAmounts(entitlements);

    return match(feature)
      .with('AI_PARSE', () => t('benefits.aiParsing.title'))
      .with('VOICE_NOTE', () =>
        t('benefits.voiceNote.title', {
          premium: formatAmount(premium.voiceNote),
          premiumMinutes: formatAmount(premium.voiceNoteMinutes),
        }),
      )
      .with('NUDGE', () => t('benefits.nudge.title'))
      .with('CHEER', () => t('benefits.cheer.title'))
      .with('FRIEND', () => t('benefits.friends.title'))
      .with('TODO_CATEGORY', () =>
        t('benefits.categories.title', { premium: formatAmount(premium.category) }),
      )
      .with('AI_REPORT', () => t('benefits.aiReport.title'))
      .with('AI_SUGGESTION', () => t('benefits.aiRepeat.title'))
      .with('CUSTOM_REMINDER_TIME', () => t('benefits.reminder.title'))
      .with('APP_ICON', () => t('benefits.appIcon.title'))
      .with('CALENDAR_IMPORT', () => t('benefits.calendarImport.title'))
      .exhaustive();
  };
}
