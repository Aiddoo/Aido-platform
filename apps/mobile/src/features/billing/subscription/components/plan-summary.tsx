import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  CrownDuoIcon,
  HStack,
  SettingsListGroup,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import { match } from 'ts-pattern';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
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
