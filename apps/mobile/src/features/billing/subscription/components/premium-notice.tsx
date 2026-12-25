import { PremiumAccessPolicy } from '@src/features/identity/user/domains/premium-access.model';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import type { PlanType } from '@src/shared/domains/plan-type.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Button, InlineAlert, SurfaceCard, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Chip } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match, P } from 'ts-pattern';

import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { useOpenSubscriptionManagement } from '../hooks/use-open-subscription-management';
import { useSuspenseSubscriptionReceipt } from '../hooks/use-suspense-subscription-receipt';
import type { SubscriptionReceiptViewModel } from '../utils/subscription-receipt.view-model';

type PremiumNoticeProps = Pick<ComponentProps<typeof Text>, 'className'>;

/** 결제가 확인되지 않았으면 고칠 곳을, 체험은 끝나기 며칠 전부터, 그 밖의 프리미엄은 이어질 길이 없을 때 하루 안에 끝나면 알린다 */
export function PremiumNotice({ className }: PremiumNoticeProps) {
  const { t } = useTranslation(['subscription', 'common']);
  const receipt = useSuspenseSubscriptionReceipt();
  const toDaysLeftBadge = (daysLeft: number) =>
    match(daysLeft)
      .with(0, () => t('common:relativeDay.today'))
      .with(1, () => t('endingNotice.badgeTomorrow'))
      .otherwise((days) => t('endingNotice.badgeDaysLeft', { days }));

  // 보상 기간은 구독 버튼으로, 취소한 결제 구독은 스토어에서 자동 갱신을 다시 켜서 이어 간다
  return match(receipt)
    .with({ endingNotice: null }, () => null)
    .with(
      { variant: 'paid', endingNotice: { type: 'paymentUnconfirmed' } },
      ({ endingNotice: { date } }) => (
        <PremiumNotice.PaymentUnconfirmed date={date} className={className} />
      ),
    )
    .with({ variant: 'trial', endingNotice: P.nonNullable }, ({ endingNotice }) => (
      <EndingNotice
        badge={toDaysLeftBadge(endingNotice.daysLeft)}
        message={t(getTrialEndingMessageKey(endingNotice), {
          days: endingNotice.daysLeft,
          plan: t(PLAN_NAME_KEYS[endingNotice.planType ?? 'unknown']),
        })}
        className={className}
      />
    ))
    .with(
      { variant: 'paid', endingNotice: { type: 'annualRenewing' } },
      ({ endingNotice: { daysLeft } }) => (
        <EndingNotice
          badge={toDaysLeftBadge(daysLeft)}
          message={match(daysLeft)
            .with(0, () => t('endingNotice.annualRenewingToday'))
            .with(1, () => t('endingNotice.annualRenewingTomorrow'))
            .otherwise((days) => t('endingNotice.annualRenewing', { days }))}
          className={className}
        />
      ),
    )
    .with({ variant: 'paid', endingNotice: 'today' }, () => (
      <EndingNotice
        badge={t('common:relativeDay.today')}
        message={t('endingNotice.paidToday')}
        className={className}
      />
    ))
    .with({ variant: 'paid', endingNotice: 'tomorrow' }, () => (
      <EndingNotice
        badge={t('endingNotice.badgeTomorrow')}
        message={t('endingNotice.paidTomorrow')}
        className={className}
      />
    ))
    .with({ variant: 'reward', endingNotice: 'today' }, () => (
      <EndingNotice
        badge={t('common:relativeDay.today')}
        message={t('endingNotice.today')}
        className={className}
      />
    ))
    .with({ variant: 'reward', endingNotice: 'tomorrow' }, () => (
      <EndingNotice
        badge={t('endingNotice.badgeTomorrow')}
        message={t('endingNotice.tomorrow')}
        className={className}
      />
    ))
    .exhaustive();
}

interface EndingNoticeProps extends PremiumNoticeProps {
  badge: string;
  message: string;
}

function EndingNotice({ badge, message, className }: EndingNoticeProps) {
  return (
    <InlineAlert
      status="accent"
      accessibilityRole="summary"
      className={cn('rounded-2xl bg-main/10', className)}
      testID="subscription-ending-notice"
      image={
        <Chip size="sm" pointerEvents="none" className="self-center bg-main">
          <Text size="e1" weight="bold" className="text-white tabular-nums dark:text-gray-1">
            {badge}
          </Text>
        </Chip>
      }
      title={message}
    />
  );
}

/** 긴 영수증 아래까지 내리지 않아도 결제 수단을 고칠 수 있게 스토어 구독 관리로 가는 버튼을 안내 안에 둔다 */
function PremiumNoticePaymentUnconfirmed({
  date,
  className,
}: PremiumNoticeProps & { date: Instant }) {
  const { t } = useTranslation('subscription');
  const openSubscriptionManagement = useOpenSubscriptionManagement();
  const formatDate = useFormatReceiptDate('fullDate');

  return (
    <InlineAlert
      status="warning"
      accessibilityRole="alert"
      className={cn('items-start rounded-2xl', className)}
      testID="subscription-payment-unconfirmed"
      title={t('paymentUnconfirmed.title')}
      description={t('paymentUnconfirmed.description', { date: formatDate(date) })}
      action={
        <Button size="small" display="inline" color="dark" onPress={openSubscriptionManagement}>
          {t('subscriber.manageButton')}
        </Button>
      }
    />
  );
}
PremiumNotice.PaymentUnconfirmed = PremiumNoticePaymentUnconfirmed;

const PLAN_NAME_KEYS = {
  annual: 'endingNotice.plan.annual',
  monthly: 'endingNotice.plan.monthly',
  unknown: 'endingNotice.plan.unknown',
} as const satisfies Record<PlanType | 'unknown', string>;

type TrialEndingNotice = NonNullable<
  Extract<SubscriptionReceiptViewModel, { variant: 'trial' }>['endingNotice']
>;

/** 자동 갱신이 켜져 있으면 결제가, 꺼져 있으면 체험 끝이 사용자가 알아야 할 일이다 */
function getTrialEndingMessageKey({ daysLeft, willRenew }: TrialEndingNotice) {
  return match({ daysLeft, willRenew })
    .with({ willRenew: true, daysLeft: 0 }, () => 'endingNotice.trialRenewingToday' as const)
    .with({ willRenew: true, daysLeft: 1 }, () => 'endingNotice.trialRenewingTomorrow' as const)
    .with({ willRenew: true }, () => 'endingNotice.trialRenewing' as const)
    .with({ willRenew: false, daysLeft: 0 }, () => 'endingNotice.trialCancelledToday' as const)
    .with({ willRenew: false, daysLeft: 1 }, () => 'endingNotice.trialCancelledTomorrow' as const)
    .with({ willRenew: false }, () => 'endingNotice.trialCancelled' as const)
    .exhaustive();
}

function PremiumNoticeGrantEnded({ className }: PremiumNoticeProps) {
  const { t } = useTranslation('subscription');
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const grantEndedAt = PremiumAccessPolicy.findRecentGrantEndedAt(user.premiumAccess);

  if (grantEndedAt == null) {
    return null;
  }

  return (
    <SurfaceCard className={cn('px-4 py-3', className)}>
      <Text size="b4" shade={7} align="center" lineBreakStrategyIOS="hangul-word">
        {t('paywall.grantEnded', {
          date: formatYearAwareDateLabel(grantEndedAt, todayKey, dateFormatContext),
        })}
      </Text>
    </SurfaceCard>
  );
}
PremiumNotice.GrantEnded = PremiumNoticeGrantEnded;
