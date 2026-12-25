import type { Instant } from '@src/shared/date/instant';
import type { PlanType } from '@src/shared/domains/plan-type.model';
import { useTranslation } from '@src/shared/i18n';
import { HStack, Text, type TextColor, TextSkeleton, VStack } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { match, P } from 'ts-pattern';

import { SubscriptionOfferingPolicy } from '../domains/subscription-offering.model';
import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { useSuspenseSubscriptionReceipt } from '../hooks/use-suspense-subscription-receipt';
import { useGetOfferingsQueryOptions } from '../queries/subscription.queries';
import { getPlanNameLabelKey, getPlanPriceLabelKey } from '../utils/subscription-label.view-model';
import { getReceiptDateLabel } from '../utils/subscription-receipt.view-model';

/** 출처마다 보이는 줄과 순서가 달라 줄을 한 줄씩 적는다. 없는 줄은 값이 없을 때만 빠진다 */
export function SubscriptionBillingList() {
  const { t } = useTranslation(['subscription', 'common']);
  const receipt = useSuspenseSubscriptionReceipt();
  const formatDate = useFormatReceiptDate(getReceiptDateLabel(receipt.variant));
  const planPrices = usePlanPrices({
    isEnabled:
      (receipt.variant === 'paid' || receipt.variant === 'trial') && receipt.details != null,
  });

  return match(receipt)
    .with({ variant: 'admin' }, ({ details }) => (
      <VStack>
        <Row
          type="account"
          label={t('receipt.rows.account')}
          value={t('receipt.rows.accountAdmin')}
        />
        {details.rewardRecordEndsAt != null && (
          <Row
            type="rewardRecord"
            label={t('receipt.rows.rewardRecord')}
            value={t('receipt.rows.until', { date: formatDate(details.rewardRecordEndsAt) })}
          />
        )}
        {details.bankedDays != null && (
          <Row
            type="bankedReward"
            label={t('receipt.rows.bankedReward')}
            value={t('receipt.rows.days', { count: details.bankedDays })}
          />
        )}
      </VStack>
    ))
    .with({ variant: 'paid', details: null }, { variant: 'trial', details: null }, () => null)
    .with({ variant: 'paid', details: P.nonNullable }, ({ details }) => (
      <VStack>
        <PlanRow planType={details.planType} planPrices={planPrices} />
        {match(details.billing)
          .with({ type: 'paymentUnconfirmed' }, ({ date }) => (
            <Row
              type="paymentCheckBy"
              label={t('receipt.rows.paymentCheckBy')}
              value={t('receipt.rows.until', { date: formatDate(date) })}
              valueColor="accent"
            />
          ))
          .with({ type: 'nextBillingDate' }, ({ date }) => (
            <Row
              type="nextBillingDate"
              label={t('receipt.rows.nextBillingDate')}
              value={formatDate(date)}
            />
          ))
          .with({ type: 'renewalPending' }, () => <RenewalPendingRow />)
          .with({ type: 'subscriptionEndsOn' }, ({ date }) => (
            <Row
              type="subscriptionEndsOn"
              label={t('receipt.rows.subscriptionEndsOn')}
              value={formatDate(date)}
            />
          ))
          .exhaustive()}
        {match(details.billing)
          .with({ type: 'paymentUnconfirmed' }, () => (
            <Row
              type="paymentUnconfirmed"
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
        <PlanRow planType={details.planType} planPrices={planPrices} />
        <Row
          type="trialEndsOn"
          label={t('receipt.rows.trialEndsOn')}
          value={formatDate(details.trialEndsOn)}
        />
        {match(details.billing)
          .with({ type: 'firstBillingDate' }, ({ date }) => {
            const price = planPrices[details.planType ?? TRIAL_FALLBACK_PLAN_TYPE];

            return (
              <Row
                type="firstBillingDate"
                label={t('receipt.rows.firstBillingDate')}
                value={
                  price == null
                    ? formatDate(date)
                    : t('receipt.rows.dateWithPrice', { date: formatDate(date), price })
                }
              />
            );
          })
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
        <Row
          type="rewardPeriod"
          label={t('receipt.rows.rewardPeriod')}
          value={t('receipt.rows.until', { date: formatDate(details.periodEndsAt) })}
        />
        {details.chained != null && (
          <Row
            type="bankedReward"
            label={t('receipt.rows.bankedReward')}
            value={t('receipt.rows.days', { count: details.chained.bankedDays })}
          />
        )}
        {details.chained != null && (
          <Row
            type="overallPeriod"
            label={t('receipt.rows.overallPeriod')}
            value={t('receipt.rows.until', { date: formatDate(details.chained.overallEndsAt) })}
          />
        )}
        <Row
          type="daysLeft"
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

/** 체험 뒤 첫 결제 금액에 쓸 요금제. 서버가 모르면 체험을 두는 연간이다(스토어 설정) */
const TRIAL_FALLBACK_PLAN_TYPE = 'annual' satisfies PlanType;

interface RowProps {
  /** 테스트와 기기 확인이 줄을 가리키는 이름 */
  type: string;
  label: string;
  value: string;
  valueColor?: TextColor;
}

/** 값이 길면 이름 아래 줄로 내려가 큰 글자와 영어에서도 잘리지 않는다 */
function Row({ type, label, value, valueColor }: RowProps) {
  return (
    <HStack
      align="center"
      justify="between"
      className="min-h-11 flex-wrap gap-x-4 py-2"
      testID={`subscription-receipt-row-${type}`}
    >
      <Text size="b3" color="muted">
        {label}
      </Text>
      <Text size="b3" weight="bold" color={valueColor} className="tabular-nums">
        {value}
      </Text>
    </HStack>
  );
}

function RowLoading({ label }: Pick<RowProps, 'label'>) {
  return (
    <HStack align="center" justify="between" className="min-h-11 flex-wrap gap-x-4 py-2">
      <Text size="b3" color="muted">
        {label}
      </Text>
      <TextSkeleton size="b3" className="w-24" />
    </HStack>
  );
}
Row.Loading = RowLoading;

/** 가장 흔한 결제 구독과 같은 세 줄로 자리를 잡는다 */
function SubscriptionBillingListLoading() {
  const { t } = useTranslation('subscription');

  return (
    <VStack>
      <Row.Loading label={t('receipt.rows.plan')} />
      <Row.Loading label={t('receipt.rows.nextBillingDate')} />
      <Row.Loading label={t('receipt.rows.subscriptionStatus')} />
    </VStack>
  );
}
SubscriptionBillingList.Loading = SubscriptionBillingListLoading;

function PlanRow({
  planType,
  planPrices,
}: {
  planType: PlanType | null;
  planPrices: Record<PlanType, string | null>;
}) {
  const { t } = useTranslation('subscription');
  const price = planType == null ? null : planPrices[planType];
  const name = t(planType == null ? 'receipt.rows.planUnknown' : getPlanNameLabelKey(planType));

  return (
    <Row
      type="plan"
      label={t('receipt.rows.plan')}
      value={price == null ? name : t('receipt.rows.planWithPrice', { plan: name, price })}
    />
  );
}

function RenewalPendingRow() {
  const { t } = useTranslation('subscription');

  return (
    <Row
      type="renewalPending"
      label={t('receipt.rows.nextBillingDate')}
      value={t('receipt.rows.renewalPending')}
      valueColor="muted"
    />
  );
}

function AutoRenewalRow({ willRenew }: { willRenew: boolean }) {
  const { t } = useTranslation('subscription');

  return (
    <Row
      type="autoRenewal"
      label={t('receipt.rows.subscriptionStatus')}
      value={willRenew ? t('receipt.rows.autoRenewalOn') : t('receipt.rows.autoRenewalOff')}
      valueColor={willRenew ? 'accent' : 'muted'}
    />
  );
}

function BankedRewardRow({
  banked,
  formatDate,
}: {
  banked: { days: number; endsAt: Instant | null };
  formatDate: (date: Instant) => string;
}) {
  const { t } = useTranslation('subscription');

  return (
    <Row
      type="bankedReward"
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
function usePlanPrices({ isEnabled }: { isEnabled: boolean }): Record<PlanType, string | null> {
  const { t } = useTranslation('subscription');
  const { data: availability } = useQuery({
    ...useGetOfferingsQueryOptions(),
    enabled: isEnabled,
    throwOnError: false,
  });
  const offering = availability?.status === 'available' ? availability.offering : null;
  const formatPlanPrice = (planType: PlanType) => {
    const plan =
      offering == null ? null : SubscriptionOfferingPolicy.findPlanByType(offering, planType);
    return plan == null ? null : t(getPlanPriceLabelKey(planType), { price: plan.priceString });
  };

  return { annual: formatPlanPrice('annual'), monthly: formatPlanPrice('monthly') };
}
