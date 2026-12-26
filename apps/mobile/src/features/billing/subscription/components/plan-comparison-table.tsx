import { useTrack } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  CheckIcon,
  HintPopoverContent,
  HStack,
  InfoIcon,
  type QueryErrorFallbackProps,
  QueryErrorFallback,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Popover, PressableFeedback, Separator, Surface } from 'heroui-native';
import { useState } from 'react';
import { match } from 'ts-pattern';

import { EntitlementPolicy, type PlanValue } from '../domains/entitlement.model';
import { useFormatPlanValue } from '../hooks/use-format-plan-value';
import { useSubscriptionParams } from '../hooks/use-subscription-params';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import {
  getPlanFeatureLabelKeys,
  getPlanLimitFeatures,
  type PlanFeature,
} from '../utils/plan-feature-label.view-model';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';

/** 두 값 칸은 글꼴 배율을 따라 같은 폭으로 넓어져 모든 줄의 숫자가 같은 세로선에 선다 */
const VALUE_COLUMN_WIDTH = 80;
const PREMIUM_BAND_INSET = 6;
/** 정보 아이콘이 마지막 낱말과 떨어져 혼자 다음 줄로 내려가지 않게 붙인다 */
const NBSP = '\u00A0';
/** 이름 칸의 위아래 여백(py-3)만큼만 넓혀 옆 줄 이름과 누르는 영역이 겹치지 않는다. 한 줄 이름은 44에 2~3pt 모자란다 */
const TERM_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

/** 무료와 프리미엄 비교표. 숫자는 모두 서버 스냅샷에서 오고, 이름을 누르면 설명이 떠서 줄이 밀리지 않는다 */
export function PlanComparisonTable() {
  const { t } = useTranslation('subscription');
  const [{ feature: blockedFeature }] = useSubscriptionParams();
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  // 서버가 무료에도 연 기능은 프리미엄에만 있다고 말하지 않는다
  const isPremiumOnly = (feature: PlanFeature) =>
    !EntitlementPolicy.canUseOnPlan(entitlements, feature, 'free');

  return (
    <Surface className="gap-3 px-0 py-3">
      <VStack>
        <PlanColumns />
        {getPlanLimitFeatures(blockedFeature).map((feature) => (
          <LimitRow key={feature} feature={feature} />
        ))}
      </VStack>

      <VStack className="px-4">
        <Separator />
        <Text
          size="b4"
          weight="bold"
          color="accent"
          accessibilityRole="header"
          className="pt-3 pb-1"
        >
          {t('planComparison.premiumOnly')}
        </Text>
        {isPremiumOnly('AI_REPORT') && <PremiumOnlyRow feature="AI_REPORT" />}
        {isPremiumOnly('AI_SUGGESTION') && <PremiumOnlyRow feature="AI_SUGGESTION" />}
        {isPremiumOnly('CUSTOM_REMINDER_TIME') && <PremiumOnlyRow feature="CUSTOM_REMINDER_TIME" />}
        {isPremiumOnly('APP_ICON') && <PremiumOnlyRow feature="APP_ICON" />}
      </VStack>
    </Surface>
  );
}

/** 받은 뒤와 같은 줄과 이름이라 높이가 바뀌지 않는다 */
function PlanComparisonTableLoading() {
  const { t } = useTranslation('subscription');
  const [{ feature: blockedFeature }] = useSubscriptionParams();

  return (
    <Surface accessibilityState={{ busy: true }} className="gap-3 px-0 py-3">
      <VStack>
        <PlanColumns />
        {getPlanLimitFeatures(blockedFeature).map((feature) => (
          <LimitRow.Loading key={feature} feature={feature} />
        ))}
      </VStack>

      <VStack className="px-4">
        <Separator />
        <Text size="b4" weight="bold" color="accent" className="pt-3 pb-1">
          {t('planComparison.premiumOnly')}
        </Text>
        <PremiumOnlyRow feature="AI_REPORT" />
        <PremiumOnlyRow feature="AI_SUGGESTION" />
        <PremiumOnlyRow feature="CUSTOM_REMINDER_TIME" />
        <PremiumOnlyRow feature="APP_ICON" />
      </VStack>
    </Surface>
  );
}
PlanComparisonTable.Loading = PlanComparisonTableLoading;

function PlanComparisonTableError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
PlanComparisonTable.Error = PlanComparisonTableError;

/** 두 요금제 이름. 프리미엄 칸 뒤에 옅은 띠를 깔아 위아래로 훑어 읽게 한다 */
function PlanColumns() {
  const { t } = useTranslation('subscription');
  const valueColumnWidth = useValueColumnWidth();

  return (
    <>
      <Box
        className="absolute inset-y-0 rounded-field bg-accent-soft"
        style={{ right: PREMIUM_BAND_INSET, width: valueColumnWidth }}
      />
      <HStack
        align="center"
        justify="end"
        className="min-h-10"
        style={{ paddingRight: PREMIUM_BAND_INSET }}
      >
        <Text
          size="b4"
          weight="semibold"
          color="muted"
          align="center"
          style={{ width: valueColumnWidth }}
        >
          {t('upsell.free')}
        </Text>
        <Text
          size="b4"
          weight="bold"
          color="accent"
          align="center"
          style={{ width: valueColumnWidth }}
        >
          {t('upsell.premium')}
        </Text>
      </HStack>
    </>
  );
}

function LimitRow({ feature }: { feature: PlanFeature }) {
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { free, premium } = EntitlementPolicy.getPlanFeatureComparison(entitlements, feature);

  return (
    <HStack align="center" className="min-h-12 pl-4" style={{ paddingRight: PREMIUM_BAND_INSET }}>
      <Box className="flex-1 items-start py-3 pr-3">
        <Term feature={feature} />
      </Box>
      <Cell value={free} />
      <Cell value={premium} isPremium />
    </HStack>
  );
}

function LimitRowLoading({ feature }: { feature: PlanFeature }) {
  return (
    <HStack align="center" className="min-h-12 pl-4" style={{ paddingRight: PREMIUM_BAND_INSET }}>
      <Box className="flex-1 items-start py-3 pr-3">
        <Term feature={feature} />
      </Box>
      <Cell.Loading />
      <Cell.Loading />
    </HStack>
  );
}
LimitRow.Loading = LimitRowLoading;

function PremiumOnlyRow({ feature }: { feature: PlanFeature }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack align="center" gap={8} className="min-h-11 py-2">
      <CheckIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-accent"
      />
      <Box className="flex-1 items-start">
        <Term feature={feature} />
      </Box>
    </HStack>
  );
}

function Term({ feature }: { feature: PlanFeature }) {
  const { t } = useTranslation('subscription');
  const { trackEvent } = useTrack();
  const fontScaledSize = useFontScaledSize();
  const [isOpen, setIsOpen] = useState(false);
  const { label: labelKey, term: termKey } = getPlanFeatureLabelKeys(feature);
  const label = t(labelKey);

  const handleOpenChange = (nextIsOpen: boolean) => {
    setIsOpen(nextIsOpen);
    if (nextIsOpen) {
      trackEvent('plan_comparison_term_opened', {
        feature: getPremiumGateAnalyticsFeature(feature),
      });
    }
  };

  return (
    <Popover isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t('planComparison.hint')}
          hitSlop={TERM_HIT_SLOP}
          testID={`plan-comparison-term-${feature}`}
        >
          <Text size="b3" weight="semibold">
            {label}
            {NBSP}
            <InfoIcon
              width={fontScaledSize(14)}
              height={fontScaledSize(14)}
              colorClassName="text-muted"
              faceColorClassName="text-accent-face-muted"
            />
          </Text>
        </PressableFeedback>
      </Popover.Trigger>
      <HintPopoverContent placement="bottom" align="start" title={label} description={t(termKey)} />
    </Popover>
  );
}

function Cell({ value, isPremium = false }: { value: PlanValue; isPremium?: boolean }) {
  const formatPlanValue = useFormatPlanValue();
  const fontScaledSize = useFontScaledSize();
  const valueColumnWidth = useValueColumnWidth();
  const label = formatPlanValue(value);
  const markSize = fontScaledSize(20);

  return (
    <Box className="items-center px-1 py-3" style={{ width: valueColumnWidth }}>
      {match(value)
        .with({ type: 'included' }, () => (
          <Box
            accessible
            accessibilityRole="text"
            accessibilityLabel={label}
            className="items-center justify-center rounded-full bg-accent"
            style={{ width: markSize, height: markSize }}
          >
            <CheckIcon
              width={fontScaledSize(12)}
              height={fontScaledSize(12)}
              colorClassName="text-accent-foreground"
            />
          </Box>
        ))
        .with({ type: 'excluded' }, () => (
          <Box
            accessible
            accessibilityRole="text"
            accessibilityLabel={label}
            className="items-center justify-center"
            style={{ width: markSize, height: markSize }}
          >
            <Box className="h-0.5 w-2.5 rounded-full bg-outline" />
          </Box>
        ))
        .with({ type: 'amount' }, { type: 'unlimited' }, () => (
          <Text
            size="b4"
            weight={isPremium ? 'bold' : 'medium'}
            color={isPremium ? 'accent' : 'muted'}
            align="center"
            className="tabular-nums"
          >
            {label}
          </Text>
        ))
        .exhaustive()}
    </Box>
  );
}

function CellLoading() {
  const valueColumnWidth = useValueColumnWidth();

  return (
    <Box className="items-center px-1 py-3" style={{ width: valueColumnWidth }}>
      <TextSkeleton size="b4" className="w-10" />
    </Box>
  );
}
Cell.Loading = CellLoading;

function useValueColumnWidth() {
  const fontScaledSize = useFontScaledSize();
  return fontScaledSize(VALUE_COLUMN_WIDTH);
}
