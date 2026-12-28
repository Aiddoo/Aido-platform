import type { Instant } from '@src/shared/date/instant';
import type { PlanType } from '@src/shared/domains/plan-type.model';
import { useTranslation } from '@src/shared/i18n';
import { VStack } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { match, P } from 'ts-pattern';

import { SubscriptionOfferingPolicy } from '../domains/subscription-offering.model';
import type { ReceiptDateFormatter } from '../hooks/use-format-receipt-date';
import { useGetOfferingsQueryOptions } from '../queries/subscription.queries';
import { getPlanNameLabelKey, getPlanPriceLabelKey } from '../utils/subscription-label.view-model';
import {
  getBillingPricePlanType,
  type SubscriptionReceiptViewModel,
} from '../utils/subscription-receipt.view-model';
import { SubscriptionDetailRow } from './subscription-detail-row';

interface SubscriptionBillingListProps {
  receipt: SubscriptionReceiptViewModel;
  formatDate: ReceiptDateFormatter;
}

/** 출처마다 보이는 줄과 순서가 달라 줄을 한 줄씩 적는다. 없는 줄은 값이 없을 때만 빠진다 */
export function SubscriptionBillingList({ receipt, formatDate }: SubscriptionBillingListProps) {
  const { t } = useTranslation(['subscription', 'common']);
  const price = usePlanPrice(getBillingPricePlanType(receipt));

  return match(receipt)
    .with({ variant: 'admin' }, ({ details }) => (
      <VStack>
        <SubscriptionDetailRow
          testID="subscription-receipt-row-account"
          label={t('receipt.rows.account')}
          value={t('receipt.rows.accountAdmin')}
        />
        {details.rewardRecordEndsAt != null && (
          <SubscriptionDetailRow
            testID="subscription-receipt-row-rewardRecord"
            label={t('receipt.rows.rewardRecord')}
            value={t('receipt.rows.until', { date: formatDate(details.rewardRecordEndsAt) })}
          />
        )}
        {details.bankedDays != null && (
          <SubscriptionDetailRow
            testID="subscription-receipt-row-bankedReward"
            label={t('receipt.rows.bankedReward')}
            value={t('receipt.rows.days', { count: details.bankedDays })}
          />
        )}
      </VStack>
    ))
    .with({ variant: 'paid', details: null }, { variant: 'trial', details: null }, () => null)
    .with({ variant: 'paid', details: P.nonNullable }, ({ details }) => (
      <VStack>
        <PlanRow planType={details.planType} price={price} />
        {match(details.billing)
          .with({ type: 'paymentUnconfirmed' }, ({ date }) => (
            <SubscriptionDetailRow
              testID="subscription-receipt-row-paymentCheckBy"
              label={t('receipt.rows.paymentCheckBy')}
              value={t('receipt.rows.until', { date: formatDate(date) })}
              valueColor="accent"
            />
          ))
          .with({ type: 'nextBillingDate' }, ({ date }) => (
            <SubscriptionDetailRow
              testID="subscription-receipt-row-nextBillingDate"
              label={t('receipt.rows.nextBillingDate')}
              value={formatDate(date)}
            />
          ))
          .with({ type: 'renewalPending' }, () => <RenewalPendingRow />)
          .with({ type: 'subscriptionEndsOn' }, ({ date }) => (
            <SubscriptionDetailRow
              testID="subscription-receipt-row-subscriptionEndsOn"
              label={t('receipt.rows.subscriptionEndsOn')}
              value={formatDate(date)}
            />
          ))
          .exhaustive()}
        {match(details.billing)
          .with({ type: 'paymentUnconfirmed' }, () => (
            <SubscriptionDetailRow
              testID="subscription-receipt-row-paymentUnconfirmed"
              label={t('receipt.rows.subscriptionStatus')}
              value={t('receipt.rows.paymentUnconfirmed')}
              valueColor="accent"
            />
          ))
          .with(
            { type: 'nextBillingDate' },
            { type: 'renewalPending' },
            { type: 'subscriptionEndsOn' },
            () => <AutoRenewalRow willRenew={details.willRenew} />,
          )
          .exhaustive()}
        {details.banked != null && (
          <BankedRewardRow banked={details.banked} formatDate={formatDate} />
        )}
      </VStack>
    ))
    .with({ variant: 'trial', details: P.nonNullable }, ({ details }) => (
      <VStack>
        <PlanRow planType={details.planType} price={price} />
        <SubscriptionDetailRow
          testID="subscription-receipt-row-trialEndsOn"
          label={t('receipt.rows.trialEndsOn')}
          value={formatDate(details.trialEndsOn)}
        />
        {match(details.billing)
          .with({ type: 'firstBillingDate' }, ({ date }) => (
            <SubscriptionDetailRow
              testID="subscription-receipt-row-firstBillingDate"
              label={t('receipt.rows.firstBillingDate')}
              value={
                price == null
                  ? formatDate(date)
                  : t('receipt.rows.dateWithPrice', { date: formatDate(date), price })
              }
            />
          ))
          .with({ type: 'renewalPending' }, () => <RenewalPendingRow />)
          .with(null, () => null)
          .exhaustive()}
        <AutoRenewalRow willRenew={details.willRenew} />
        {details.banked != null && (
          <BankedRewardRow banked={details.banked} formatDate={formatDate} />
        )}
      </VStack>
    ))
    .with({ variant: 'reward', details: null }, () => null)
    .with({ variant: 'reward', details: P.nonNullable }, ({ details }) => (
      <VStack>
        <SubscriptionDetailRow
          testID="subscription-receipt-row-rewardPeriod"
          label={t('receipt.rows.rewardPeriod')}
          value={t('receipt.rows.until', { date: formatDate(details.periodEndsAt) })}
        />
        {details.chained != null && (
          <SubscriptionDetailRow
            testID="subscription-receipt-row-bankedReward"
            label={t('receipt.rows.bankedReward')}
            value={t('receipt.rows.days', { count: details.chained.bankedDays })}
          />
        )}
        {details.chained != null && (
          <SubscriptionDetailRow
            testID="subscription-receipt-row-overallPeriod"
            label={t('receipt.rows.overallPeriod')}
            value={t('receipt.rows.until', { date: formatDate(details.chained.overallEndsAt) })}
          />
        )}
        <SubscriptionDetailRow
          testID="subscription-receipt-row-daysLeft"
          label={t('receipt.rows.daysLeft')}
          value={match(details.daysLeft.endingNotice)
            .with('today', () => t('common:relativeDay.today'))
            .with('tomorrow', () => t('endingNotice.badgeTomorrow'))
            .with(null, () => t('receipt.rows.days', { count: details.daysLeft.days }))
            .exhaustive()}
          valueColor={details.daysLeft.endingNotice == null ? 'default' : 'accent'}
        />
      </VStack>
    ))
    .exhaustive();
}

/** 가장 흔한 결제 구독과 같은 세 줄로 자리를 잡는다 */
function SubscriptionBillingListLoading() {
  const { t } = useTranslation('subscription');

  return (
    <VStack>
      <SubscriptionDetailRow.Loading label={t('receipt.rows.plan')} />
      <SubscriptionDetailRow.Loading label={t('receipt.rows.nextBillingDate')} />
      <SubscriptionDetailRow.Loading label={t('receipt.rows.subscriptionStatus')} />
    </VStack>
  );
}
SubscriptionBillingList.Loading = SubscriptionBillingListLoading;

function PlanRow({ planType, price }: { planType: PlanType | null; price: string | null }) {
  const { t } = useTranslation('subscription');
  const name = t(planType == null ? 'receipt.rows.planUnknown' : getPlanNameLabelKey(planType));

  return (
    <SubscriptionDetailRow
      testID="subscription-receipt-row-plan"
      label={t('receipt.rows.plan')}
      value={
        planType == null || price == null
          ? name
          : t('receipt.rows.planWithPrice', { plan: name, price })
      }
    />
  );
}

function RenewalPendingRow() {
  const { t } = useTranslation('subscription');

  return (
    <SubscriptionDetailRow
      testID="subscription-receipt-row-renewalPending"
      label={t('receipt.rows.nextBillingDate')}
      value={t('receipt.rows.renewalPending')}
      valueColor="muted"
    />
  );
}

function AutoRenewalRow({ willRenew }: { willRenew: boolean }) {
  const { t } = useTranslation('subscription');

  return (
    <SubscriptionDetailRow
      testID="subscription-receipt-row-autoRenewal"
      label={t('receipt.rows.subscriptionStatus')}
      value={willRenew ? t('receipt.rows.autoRenewalOn') : t('receipt.rows.autoRenewalOff')}
      valueColor={willRenew ? 'accent' : 'muted'}
    />
  );
}

interface BankedRewardProps {
  banked: { days: number; endsAt: Instant | null };
  formatDate: SubscriptionBillingListProps['formatDate'];
}

function BankedRewardRow({ banked, formatDate }: BankedRewardProps) {
  const { t } = useTranslation('subscription');

  return (
    <SubscriptionDetailRow
      testID="subscription-receipt-row-bankedReward"
      label={t('receipt.rows.bankedReward')}
      value={
        banked.endsAt == null
          ? t('receipt.rows.days', { count: banked.days })
          : t('receipt.rows.daysUntil', { count: banked.days, date: formatDate(banked.endsAt) })
      }
    />
  );
}

/** 서버는 금액을 몰라(국가별 스토어 가격) 스토어에서 붙이고, 영수증은 서버 값으로 그려야 해 못 받아도 던지지 않는다 */
function usePlanPrice(planType: PlanType | null): string | null {
  const { t } = useTranslation('subscription');
  const { data: availability } = useQuery({
    ...useGetOfferingsQueryOptions(),
    enabled: planType != null,
    throwOnError: false,
  });

  if (planType == null || availability?.status !== 'available') {
    return null;
  }

  const plan = SubscriptionOfferingPolicy.findPlanByType(availability.offering, planType);
  return plan == null ? null : t(getPlanPriceLabelKey(planType), { price: plan.priceString });
}
