import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { CheckIcon, H3, HStack, Mascot, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { Separator, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import { EntitlementPolicy, type EntitlementSnapshot } from '../domains/entitlement.model';
import { useFormatPlanValue } from '../hooks/use-format-plan-value';
import { type ReceiptDateFormatter, useFormatReceiptDate } from '../hooks/use-format-receipt-date';
import { getPlanFeatureLabelKeys, type PlanFeature } from '../utils/plan-feature-label.view-model';
import {
  getReceiptDateLabel,
  type SubscriptionReceiptViewModel,
} from '../utils/subscription-receipt.view-model';
import { PlanSummary } from './plan-summary';
import { SubscriptionBillingList } from './subscription-billing-list';

interface SubscriptionReceiptProps {
  receipt: SubscriptionReceiptViewModel;
  entitlements: EntitlementSnapshot;
}

/** 이용 중인 구독. 지금 상태와 다음 결제, 이번 달 쓴 만큼, 쓸 수 있는 혜택 순서다 */
export function SubscriptionReceipt({ receipt, entitlements }: SubscriptionReceiptProps) {
  const { t } = useTranslation('subscription');
  const { variant, footnote } = receipt;
  const formatDate = useFormatReceiptDate(getReceiptDateLabel(variant));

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
          <SubscriptionBillingList receipt={receipt} formatDate={formatDate} />
          <SubscriptionReceipt.Footnote footnote={footnote} formatDate={formatDate} />
        </VStack>
      </Surface>

      <PlanSummary.Quota entitlements={entitlements} />

      <SubscriptionReceipt.Benefits entitlements={entitlements} />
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

      <SubscriptionReceipt.Benefits />
    </VStack>
  );
}
SubscriptionReceipt.Loading = SubscriptionReceiptLoading;

interface FootnoteProps {
  footnote: SubscriptionReceiptViewModel['footnote'];
  formatDate: ReceiptDateFormatter;
}

function SubscriptionReceiptFootnote({ footnote, formatDate }: FootnoteProps) {
  const { t } = useTranslation('subscription');

  if (footnote == null) {
    return null;
  }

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
SubscriptionReceipt.Footnote = SubscriptionReceiptFootnote;

/** 결제 안내의 비교표와 같은 이름과 순서다. 이름은 바로 보이고 숫자는 받는 대로 채운다 */
function SubscriptionReceiptBenefits({ entitlements }: { entitlements?: EntitlementSnapshot }) {
  const { t } = useTranslation('subscription');
  const formatPlanValue = useFormatPlanValue();
  const getBenefitProps = (feature: PlanFeature) => {
    const premium =
      entitlements == null
        ? null
        : EntitlementPolicy.getPlanFeatureComparison(entitlements, feature).premium;
    const label = t(getPlanFeatureLabelKeys(feature).label);
    if (premium == null || premium.type === 'included') {
      return { label };
    }
    return { label, amount: formatPlanValue(premium) };
  };

  return (
    <Surface className="gap-2">
      <Text size="b2" weight="bold" accessibilityRole="header">
        {t('subscriber.benefitsTitle')}
      </Text>
      <VStack>
        <Benefit {...getBenefitProps('VOICE_NOTE')} />
        <Benefit {...getBenefitProps('AI_PARSE')} />
        <Benefit {...getBenefitProps('NUDGE')} />
        <Benefit {...getBenefitProps('FRIEND')} />
        <Benefit {...getBenefitProps('TODO_CATEGORY')} />
        <Benefit {...getBenefitProps('CALENDAR_IMPORT')} />
        <Benefit {...getBenefitProps('AI_REPORT')} />
        <Benefit {...getBenefitProps('AI_SUGGESTION')} />
        <Benefit {...getBenefitProps('CUSTOM_REMINDER_TIME')} />
        <Benefit {...getBenefitProps('APP_ICON')} />
        <Benefit label={t('benefits.future')} />
      </VStack>
    </Surface>
  );
}
SubscriptionReceipt.Benefits = SubscriptionReceiptBenefits;

function Benefit({ label, amount }: { label: string; amount?: string }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={10} align="center" className="min-h-10 py-1.5">
      <CheckIcon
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
