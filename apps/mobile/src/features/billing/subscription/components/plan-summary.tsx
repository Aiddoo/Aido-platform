import type { PlanQuotaFeatureKey } from '@aido/api/vocabulary';
import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  AiFilledIcon,
  ArrowRightIcon,
  CrownDuoIcon,
  HStack,
  SettingsListGroup,
  Meter,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useQuotaStatus } from '../hooks/use-quota-status';
import { useSuspenseSubscriptionReceipt } from '../hooks/use-suspense-subscription-receipt';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getPlanSummary } from '../utils/plan-summary.view-model';
import { RemainingQuota } from './remaining-quota';

export function PlanSummary() {
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  return match(EntitlementPolicy.hasFullAccess(entitlements))
    .with(false, () => <RemainingQuota />)
    .with(true, () => <PlanSummary.Premium />)
    .exhaustive();
}

function PlanSummaryPremium() {
  const { t } = useTranslation('subscription');
  const navigate = useMyPageMenuNavigate();
  const { headline, dateLabel, period, note } = getPlanSummary(useSuspenseSubscriptionReceipt());
  const formatDate = useFormatReceiptDate(dateLabel);

  return (
    <PressableFeedback
      accessibilityRole="button"
      onPress={() => navigate(SUBSCRIPTION_PATHNAME)}
      className="rounded-3xl bg-surface p-4"
      testID="plan-summary-premium"
    >
      <VStack gap={12}>
        <HStack gap={12} align="center">
          <SettingsListGroup.Icon Icon={CrownDuoIcon} />

          <VStack flex={1} gap={2}>
            <Text size="b2" weight="bold">
              {match(headline)
                .with({ type: 'subscription', planType: 'annual' }, () => t('planSummary.annual'))
                .with({ type: 'subscription', planType: 'monthly' }, () => t('planSummary.monthly'))
                .with({ type: 'subscription', planType: null }, () => t('planSummary.unknown'))
                .with({ type: 'trial' }, () => t('receipt.trial.title'))
                .with({ type: 'reward' }, () => t('receipt.reward.title'))
                .with({ type: 'admin' }, () => t('receipt.admin.title'))
                .exhaustive()}
            </Text>

            {period != null && (
              <Text size="b4" color="muted">
                {match(period)
                  .with({ type: 'paymentUnconfirmed' }, ({ date }) =>
                    t('planSummary.paymentUnconfirmed', { date: formatDate(date) }),
                  )
                  .with({ type: 'renewalPending' }, () => t('receipt.rows.renewalPending'))
                  .with({ type: 'nextBilling' }, ({ date }) =>
                    t('planSummary.nextBilling', { date: formatDate(date) }),
                  )
                  .with({ type: 'firstBilling' }, ({ date }) =>
                    t('planSummary.firstBilling', { date: formatDate(date) }),
                  )
                  .with({ type: 'endsOn' }, ({ date }) =>
                    t('planSummary.endsOn', { date: formatDate(date) }),
                  )
                  .exhaustive()}
              </Text>
            )}
          </VStack>

          <ArrowRightIcon colorClassName="text-muted" />
        </HStack>

        {note != null && (
          <Text size="b4" color="muted">
            {match(note)
              .with({ type: 'rewardStartsAfterSubscription' }, ({ days }) =>
                t('receipt.footnote.rewardStartsAfterSubscription', { count: days }),
              )
              .with({ type: 'rewardStartsOn' }, ({ days, date }) =>
                t('receipt.footnote.rewardStartsOn', { count: days, date: formatDate(date) }),
              )
              .exhaustive()}
          </Text>
        )}
      </VStack>
    </PressableFeedback>
  );
}

function PlanSummaryPremiumLoading() {
  return (
    <Surface accessibilityState={{ busy: true }}>
      <HStack gap={12} align="center">
        <SettingsListGroup.Icon Icon={CrownDuoIcon} />
        <VStack flex={1} gap={2}>
          <TextSkeleton size="b2" className="w-28" />
          <TextSkeleton size="b4" className="w-40" />
        </VStack>
        <ArrowRightIcon colorClassName="text-muted" />
      </HStack>
    </Surface>
  );
}
PlanSummaryPremium.Loading = PlanSummaryPremiumLoading;
PlanSummary.Premium = PlanSummaryPremium;

/** 구독 화면이 보이는 이번 달 쓴 만큼. 프리미엄의 넉넉한 한도도 숫자로 보이고, 서버가 세지 않는 기능은 줄을 그리지 않는다 */
function PlanSummaryQuota() {
  const { t } = useTranslation('subscription');
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const now = useMinuteNow();
  const aiParse = EntitlementPolicy.findUsage(entitlements, 'AI_PARSE', now);
  const voiceNote = EntitlementPolicy.findUsage(entitlements, 'VOICE_NOTE', now);

  if (aiParse == null && voiceNote == null) {
    return null;
  }

  return (
    <Surface className="gap-4" testID="quota-summary">
      <QuotaHeader />
      <QuotaRow feature="AI_PARSE" label={t('quota.aiParse')} hint={t('quota.aiParseHint')} />
      <QuotaRow feature="VOICE_NOTE" label={t('quota.voiceNote')} />
    </Surface>
  );
}

function PlanSummaryQuotaLoading() {
  const { t } = useTranslation('subscription');

  return (
    <Surface className="gap-4" accessibilityState={{ busy: true }}>
      <QuotaHeader />
      <QuotaRow.Loading label={t('quota.aiParse')} hint={t('quota.aiParseHint')} />
      <QuotaRow.Loading label={t('quota.voiceNote')} />
    </Surface>
  );
}
PlanSummaryQuota.Loading = PlanSummaryQuotaLoading;
PlanSummary.Quota = PlanSummaryQuota;

/** 받은 뒤와 같은 카드로 자리를 잡는다. 영속 권한 캐시로 프리미엄을 알면 그 모양, 모르면 대부분인 무료 모양이다 */
function PlanSummaryLoading() {
  const { data: entitlements } = useQuery(useGetEntitlementsQueryOptions());

  if (entitlements != null && EntitlementPolicy.hasFullAccess(entitlements)) {
    return <PlanSummary.Premium.Loading />;
  }
  return <RemainingQuota.Loading />;
}
PlanSummary.Loading = PlanSummaryLoading;

PlanSummary.Error = RemainingQuota.Error;

function QuotaHeader() {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={6} align="center">
      <AiFilledIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-accent"
      />
      <Text size="b4" weight="semibold" color="muted" className="flex-1">
        {t('quota.summaryTitle')}
      </Text>
    </HStack>
  );
}

interface QuotaRowProps {
  feature: PlanQuotaFeatureKey;
  label: string;
  hint?: string;
}

/** 막대는 쓴 만큼 찬다. 다 쓴 항목만 주황으로 칠하고 다시 생기는 날을 붙인다 */
function QuotaRow({ feature, label, hint }: QuotaRowProps) {
  const { t } = useTranslation('subscription');
  const { locale } = useDateFormatContext();
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { type } = useQuotaStatus(feature);
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();
  const usage = EntitlementPolicy.findUsage(entitlements, feature, now);

  if (usage == null) {
    return null;
  }

  const isUsedUp = type === 'used-up';
  const refill = isUsedUp ? formatRefillSentence(entitlements, feature, now) : null;

  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" className="flex-1">
          {label}
        </Text>
        <Text
          size="b4"
          weight="semibold"
          color={isUsedUp ? 'accent' : 'muted'}
          className="tabular-nums"
        >
          {t('upsell.usage', {
            used: formatCount(usage.used, locale),
            limit: formatCount(usage.limit, locale),
          })}
        </Text>
      </HStack>
      <Meter
        value={usage.used}
        maximum={usage.limit}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {refill != null && (
        <Text size="e1" weight="semibold" color="muted">
          {refill}
        </Text>
      )}
      {hint != null && (
        <WordWrapText size="e1" color="muted">
          {hint}
        </WordWrapText>
      )}
    </VStack>
  );
}

function QuotaRowLoading({ label, hint }: Pick<QuotaRowProps, 'label' | 'hint'>) {
  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" className="flex-1">
          {label}
        </Text>
        <TextSkeleton size="b4" className="w-12" />
      </HStack>
      <Meter
        value={0}
        maximum={1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {hint != null && (
        <WordWrapText size="e1" color="muted">
          {hint}
        </WordWrapText>
      )}
    </VStack>
  );
}
QuotaRow.Loading = QuotaRowLoading;
