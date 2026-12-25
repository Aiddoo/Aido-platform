import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { CheckmarkIcon, H3, HStack, Mascot, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { Separator, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatPlanValue } from '../hooks/use-format-plan-value';
import { useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { useSuspenseSubscriptionReceipt } from '../hooks/use-suspense-subscription-receipt';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getPlanFeatureLabelKeys, type PlanFeature } from '../utils/plan-feature-label.view-model';
import {
  getReceiptDateLabel,
  type SubscriptionReceiptViewModel,
} from '../utils/subscription-receipt.view-model';
import { PlanSummary } from './plan-summary';
import { SubscriptionBillingList } from './subscription-billing-list';

/** 이용 중인 구독. 지금 상태와 다음 결제, 이번 달 쓴 만큼, 쓸 수 있는 혜택 순서다 */
export function SubscriptionReceipt() {
  const { t } = useTranslation('subscription');
  const { variant, footnote } = useSuspenseSubscriptionReceipt();

  return (
    <VStack gap={12}>
      <Surface className="gap-4" testID={`subscription-receipt-${variant}`}>
        <VStack gap={4} align="center">
          <Mascot pose="seated" className="h-24" />
          <H3 align="center" textBreakStrategy="highQuality">
            {t(`receipt.${variant}.title`)}
          </H3>
          <Text size="b3" color="muted" align="center" textBreakStrategy="highQuality">
            {t(`receipt.${variant}.description`)}
          </Text>
        </VStack>

        <Separator />

        <VStack gap={4}>
          <SubscriptionBillingList />
          {footnote != null && <Footnote variant={variant} footnote={footnote} />}
        </VStack>
      </Surface>

      <PlanSummary.Quota />

      <Benefits />
    </VStack>
  );
}

function SubscriptionReceiptLoading() {
  return (
    <VStack gap={12}>
      <Surface className="gap-4">
        <VStack gap={4} align="center">
          <Mascot pose="seated" className="h-24" />
          <TextSkeleton size="t2" className="w-40" />
          <TextSkeleton size="b3" className="w-52" />
        </VStack>

        <Separator />

        <VStack gap={4}>
          <SubscriptionBillingList.Loading />
          <TextSkeleton size="b4" className="w-56" />
        </VStack>
      </Surface>

      <PlanSummary.Quota.Loading />

      <Benefits />
    </VStack>
  );
}
SubscriptionReceipt.Loading = SubscriptionReceiptLoading;

interface FootnoteProps {
  variant: SubscriptionReceiptViewModel['variant'];
  footnote: NonNullable<SubscriptionReceiptViewModel['footnote']>;
}

function Footnote({ variant, footnote }: FootnoteProps) {
  const { t } = useTranslation('subscription');
  const formatDate = useFormatReceiptDate(getReceiptDateLabel(variant));

  return (
    <Text size="b4" color="muted">
      {match(footnote)
        .with({ type: 'returnsToFreePlan' }, ({ date }) =>
          t('receipt.footnote.returnsToFreePlan', { date: formatDate(date) }),
        )
        .with({ type: 'rewardStartsAfterSubscription' }, ({ days }) =>
          t('receipt.footnote.rewardStartsAfterSubscription', { count: days }),
        )
        .with({ type: 'rewardStartsOn' }, ({ days, date }) =>
          t('receipt.footnote.rewardStartsOn', { count: days, date: formatDate(date) }),
        )
        .with({ type: 'manageAutoRenewalInStore' }, () =>
          t('receipt.footnote.manageAutoRenewalInStore'),
        )
        .with({ type: 'cancelTrialInStore' }, () => t('receipt.footnote.cancelTrialInStore'))
        .exhaustive()}
    </Text>
  );
}

/** 결제 안내의 비교표와 같은 이름과 순서다. 이름은 바로 보이고 숫자는 받는 대로 채운다 */
function Benefits() {
  const { t } = useTranslation('subscription');

  return (
    <Surface className="gap-2">
      <Text size="b2" weight="bold" accessibilityRole="header">
        {t('subscriber.benefitsTitle')}
      </Text>
      <VStack>
        <FeatureBenefit feature="VOICE_NOTE" />
        <FeatureBenefit feature="AI_PARSE" />
        <FeatureBenefit feature="NUDGE" />
        <FeatureBenefit feature="FRIEND" />
        <FeatureBenefit feature="TODO_CATEGORY" />
        <FeatureBenefit feature="CALENDAR_IMPORT" />
        <FeatureBenefit feature="AI_REPORT" />
        <FeatureBenefit feature="AI_SUGGESTION" />
        <FeatureBenefit feature="CUSTOM_REMINDER_TIME" />
        <FeatureBenefit feature="APP_ICON" />
        <Benefit label={t('benefits.future')} />
      </VStack>
    </Surface>
  );
}

function FeatureBenefit({ feature }: { feature: PlanFeature }) {
  const { t } = useTranslation('subscription');
  // 화면이 권한을 이미 받아 실패도 그쪽이 다룬다. 여기서는 숫자만 비워 둔다
  const { data: entitlements } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    throwOnError: false,
  });
  const formatPlanValue = useFormatPlanValue();
  const premium =
    entitlements == null
      ? null
      : EntitlementPolicy.getPlanFeatureComparison(entitlements, feature).premium;

  return (
    <Benefit
      label={t(getPlanFeatureLabelKeys(feature).label)}
      amount={premium == null || premium.type === 'included' ? undefined : formatPlanValue(premium)}
    />
  );
}

function Benefit({ label, amount }: { label: string; amount?: string }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={10} align="center" className="min-h-10 py-1.5">
      <CheckmarkIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-accent"
      />
      <HStack align="center" justify="between" className="flex-1 flex-wrap gap-x-3">
        <Text size="b3" weight="semibold">
          {label}
        </Text>
        {amount != null && (
          <Text size="b4" color="muted" className="tabular-nums">
            {amount}
          </Text>
        )}
      </HStack>
    </HStack>
  );
}
