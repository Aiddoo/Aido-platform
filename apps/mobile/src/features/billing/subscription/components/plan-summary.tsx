import type { PlanQuotaFeatureKey } from '@aido/api/vocabulary';
import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  Button,
  CrownDuoIcon,
  HStack,
  Meter,
  type QueryErrorFallbackProps,
  SettingsListGroup,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Surface } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match } from 'ts-pattern';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useQuotaStatus } from '../hooks/use-quota-status';
import { useSuspenseSubscriptionReceipt } from '../hooks/use-suspense-subscription-receipt';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getPlanSummary } from '../utils/plan-summary.view-model';

export function PlanSummary() {
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  return match(EntitlementPolicy.hasFullAccess(entitlements))
    .with(false, () => <PlanSummary.Quota />)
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
    <Box className="rounded-3xl bg-surface p-4" accessibilityState={{ busy: true }}>
      <HStack gap={12} align="center">
        <SettingsListGroup.Icon Icon={CrownDuoIcon} />
        <VStack flex={1} gap={2}>
          <TextSkeleton size="b2" className="w-28" />
          <TextSkeleton size="b4" className="w-40" />
        </VStack>
        <ArrowRightIcon colorClassName="text-muted" />
      </HStack>
    </Box>
  );
}
PlanSummaryPremium.Loading = PlanSummaryPremiumLoading;
PlanSummary.Premium = PlanSummaryPremium;

function PlanSummaryQuota() {
  const { t } = useTranslation('subscription');
  const aiParse = useQuotaStatus('AI_PARSE');
  const voiceNote = useQuotaStatus('VOICE_NOTE');

  if (aiParse.label == null && voiceNote.label == null) {
    return null;
  }
  const isAnyUsedUp = aiParse.type === 'used-up' || voiceNote.type === 'used-up';

  return (
    <Surface className="gap-4 p-4" testID="quota-summary">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.summaryTitle')}
      </Text>
      <QuotaRow feature="AI_PARSE" label={t('quota.aiParse')} />
      <QuotaRow feature="VOICE_NOTE" label={t('quota.voiceNote')} />
      <ViewPremiumButton variant={isAnyUsedUp ? 'primary' : 'secondary'} />
    </Surface>
  );
}

function PlanSummaryQuotaLoading() {
  const { t } = useTranslation('subscription');

  return (
    <Surface className="gap-4 p-4" accessibilityState={{ busy: true }}>
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.summaryTitle')}
      </Text>
      <QuotaRow.Loading label={t('quota.aiParse')} />
      <QuotaRow.Loading label={t('quota.voiceNote')} />
      <ViewPremiumButton variant="secondary" />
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
  return <PlanSummary.Quota.Loading />;
}
PlanSummary.Loading = PlanSummaryLoading;

/** 받은 뒤와 같은 줄과 버튼 자리를 써서 실패해도 아래 메뉴가 움직이지 않는다 */
function PlanSummaryError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['subscription', 'common']);

  return (
    <Surface className="gap-4 p-4">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.loadFailed')}
      </Text>
      <QuotaRow.Error label={t('quota.aiParse')} />
      <QuotaRow.Error label={t('quota.voiceNote')} />
      <Button size="md" variant="secondary" onPress={reset}>
        {t('common:actions.retry')}
      </Button>
    </Surface>
  );
}
PlanSummary.Error = PlanSummaryError;

function ViewPremiumButton({ variant }: Pick<ComponentProps<typeof Button>, 'variant'>) {
  const { t } = useTranslation('subscription');
  const navigate = useMyPageMenuNavigate();

  return (
    <Button
      size="md"
      variant={variant}
      onPress={() => navigate(SUBSCRIPTION_PATHNAME)}
      testID="plan-summary-see-premium"
    >
      {t('upsell.viewPremium')}
    </Button>
  );
}

interface QuotaRowProps {
  feature: PlanQuotaFeatureKey;
  label: string;
}

/** 글은 남은 횟수를, 막대는 쓴 만큼을 보인다. 다 쓴 항목만 주황으로 칠하고 다시 생기는 날을 붙인다 */
function QuotaRow({ feature, label }: QuotaRowProps) {
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());
  const { type, label: remainingLabel } = useQuotaStatus(feature);
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();

  if (snapshot == null || type === 'untracked') {
    return null;
  }
  const used = EntitlementPolicy.findUsedCount(snapshot, feature);
  const limit = EntitlementPolicy.findLimit(snapshot, feature);
  if (used == null || limit == null) {
    return null;
  }

  const isUsedUp = type === 'used-up';
  const refill = isUsedUp ? formatRefillSentence(snapshot, feature, now) : null;

  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" weight="semibold" className="flex-1">
          {label}
        </Text>
        <Text
          size="b4"
          weight="semibold"
          color={isUsedUp ? 'accent' : 'muted'}
          className="tabular-nums"
        >
          {remainingLabel}
        </Text>
      </HStack>
      <Meter
        value={used}
        maximum={limit}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {refill != null && (
        <Text size="e1" weight="semibold" color="muted">
          {refill}
        </Text>
      )}
    </VStack>
  );
}

function QuotaRowLoading({ label }: Pick<QuotaRowProps, 'label'>) {
  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" weight="semibold" className="flex-1">
          {label}
        </Text>
        <TextSkeleton size="b4" className="w-12" />
      </HStack>
      <Meter
        value={0}
        max={1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </VStack>
  );
}
QuotaRow.Loading = QuotaRowLoading;

/** 횟수를 모르므로 이름과 빈 막대만 남긴다 */
function QuotaRowError({ label }: Pick<QuotaRowProps, 'label'>) {
  return (
    <VStack gap={6}>
      <Text size="b3" weight="semibold">
        {label}
      </Text>
      <Meter
        value={0}
        max={1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </VStack>
  );
}
QuotaRow.Error = QuotaRowError;
