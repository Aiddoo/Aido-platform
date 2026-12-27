import { useErrorReporter, useHaptics, useLogger } from '@src/bootstrap/providers/di-context';
import { ERROR_REPORT_MESSAGES } from '@src/core/observability/telemetry-keys';
import type { ErrorReporter } from '@src/core/ports/error-reporter';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useTranslation } from '@src/shared/i18n';
import { HStack, type QueryErrorFallbackProps, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatPercent } from '@src/shared/utils/number-format';
import { useSuspenseQuery } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import { Chip, Radio, RadioGroup, Skeleton, useRadioGroup } from 'heroui-native';
import { type ComponentProps, useEffect } from 'react';
import { match } from 'ts-pattern';

import { SUBSCRIPTION_LOG_EVENT } from '../constants/subscription-log-events';
import {
  type SubscriptionOffering,
  SubscriptionOfferingPolicy,
} from '../domains/subscription-offering.model';
import { type SubscriptionPlan, SubscriptionPlanPolicy } from '../domains/subscription-plan.model';
import { getStoreUnavailableReport, type StoreUnavailable } from '../domains/subscription.error';
import { useSelectedPlanId, useSubscriptionParams } from '../hooks/use-subscription-params';
import { useGetOfferingsQueryOptions } from '../queries/subscription.queries';
import { formatPlanAmount } from '../utils/plan-price.view-model';
import { getPremiumGateAnalyticsFeature } from '../utils/subscription-analytics';
import {
  getSubscriptionLoadFailure,
  getSubscriptionStoreUnavailableFailure,
} from '../utils/subscription-failure.view-model';
import { getFreeTrialPeriodLabelKey } from '../utils/subscription-label.view-model';
import { SubscriptionResult } from './subscription-result';

/** 고르기 전후와 받는 동안 테두리 두께가 같아 칸 크기가 바뀌지 않는다 */
const PLAN_OPTION_CLASS_NAME =
  'min-h-18 flex-row items-center gap-3 rounded-3xl border-2 border-transparent bg-surface px-4 py-3';

// 다시 시도·재진입마다 같은 설정 문제를 쌓지 않게 앱 실행마다 코드별로 한 번만 남긴다(보고자별로 센다)
const reportedStoreUnavailableCodes = new WeakMap<ErrorReporter, Set<string>>();

type PlanPickerProps = Omit<
  ComponentProps<typeof RadioGroup>,
  'children' | 'value' | 'onValueChange'
>;

/** 스토어를 쓸 수 없으면 예상한 상태라 오류 경계 대신 요금제 자리에서 안내한다 */
export function PlanPicker(props: PlanPickerProps) {
  const { data: availability, refetch } = useSuspenseQuery(useGetOfferingsQueryOptions());

  return match(availability)
    .with({ status: 'available' }, ({ offering }) => (
      <PlanPicker.Plans offering={offering} {...props} />
    ))
    .with({ status: 'unavailable' }, ({ unavailable }) => (
      <StoreUnavailableFailure unavailable={unavailable} onRetry={() => refetch()} />
    ))
    .exhaustive();
}

interface PlanPickerPlansProps extends PlanPickerProps {
  offering: SubscriptionOffering;
}

function PlanPickerPlans({ offering, ...props }: PlanPickerPlansProps) {
  const [{ view, feature }] = useSubscriptionParams();
  const [selectedPlanId, setSelectedPlanId] = useSelectedPlanId();
  const { trackEvent } = useTrack();
  const haptics = useHaptics();
  const selectedPlan = SubscriptionOfferingPolicy.findSelectedPlan(offering, selectedPlanId);
  const monthlyPlan = SubscriptionOfferingPolicy.findPlanByType(offering, 'monthly');
  const annualPlan = SubscriptionOfferingPolicy.findPlanByType(offering, 'annual');

  // 요금제를 받아 실제로 보였을 때만 센다(게이트 → 프리미엄 보기 → 페이월 → 결제 퍼널). 못 받은 상태는 세지 않는다
  useTrackView('paywall_viewed', {
    // 같은 보기·기능으로 다시 그려질 때 두 번 세지 않는 키다. 막힌 기능 없이 연 페이월은 빈 칸이다
    key: `${view}:${feature ?? ''}`,
    params: {
      view,
      ...(feature != null && { feature: getPremiumGateAnalyticsFeature(feature) }),
    },
  });

  const handleValueChange = (planId: string) => {
    const nextPlan = SubscriptionOfferingPolicy.findSelectedPlan(offering, planId);
    if (nextPlan != null && nextPlan.identifier !== selectedPlan?.identifier) {
      haptics.selection();
      trackEvent('paywall_plan_selected', {
        plan_type: nextPlan.planType,
        is_trial: SubscriptionPlanPolicy.hasFreeTrial(nextPlan),
      });
    }
    setSelectedPlanId(planId);
  };

  return (
    <RadioGroup
      className="gap-2"
      value={selectedPlan?.identifier}
      onValueChange={handleValueChange}
      {...props}
    >
      {annualPlan != null && (
        <PlanOption
          plan={annualPlan}
          discountPercent={SubscriptionOfferingPolicy.findAnnualDiscountPercent(offering)}
        />
      )}
      {monthlyPlan != null && <PlanOption plan={monthlyPlan} />}
    </RadioGroup>
  );
}
PlanPicker.Plans = PlanPickerPlans;

/** 오프라인이면 조회가 멈춰 스켈레톤이 끝나지 않는다. 연결되면 멈춘 조회가 이어서 요금제를 채운다 */
function PlanPickerLoading() {
  const { t } = useTranslation('subscription');
  const isOnline = useIsOnline();
  return match(isOnline)
    .with(false, () => <SubscriptionResult.Offline target="plans" />)
    .with(true, () => (
      <VStack gap={8} accessibilityState={{ busy: true }} testID="subscription-paywall-loading">
        <PlanOption.Loading label={t('plan.annual')} />
        <PlanOption.Loading label={t('plan.monthly')} />
      </VStack>
    ))
    .exhaustive();
}
PlanPicker.Loading = PlanPickerLoading;

function PlanPickerError({ error, reset }: QueryErrorFallbackProps) {
  return (
    <SubscriptionResult.Failure
      placement="inline"
      failure={getSubscriptionLoadFailure('plans', error)}
      onRetry={reset}
    />
  );
}
PlanPicker.Error = PlanPickerError;

interface PlanOptionProps {
  plan: SubscriptionPlan;
  /** 연간 요금제가 월간보다 싼 정도(%). 싸지 않거나 견줄 월간이 없으면 null이고, 월간에는 넘기지 않는다 */
  discountPercent?: number | null;
}

function PlanOption({ plan, discountPercent }: PlanOptionProps) {
  const { t } = useTranslation('subscription');
  const { locale } = useDateFormatContext();
  const { value: selectedPlanId } = useRadioGroup();
  const { label, periodLabel, monthlyEquivalent } = match(plan.planType)
    .with('annual', () => ({
      label: t('plan.annual'),
      periodLabel: t('plan.perYear'),
      monthlyEquivalent: t('plan.monthlyEquivalent', {
        price: formatPlanAmount(plan, SubscriptionPlanPolicy.getMonthlyPrice(plan)),
      }),
    }))
    .with('monthly', () => ({
      label: t('plan.monthly'),
      periodLabel: t('plan.perMonth'),
      monthlyEquivalent: null,
    }))
    .exhaustive();
  const discountLabel =
    discountPercent != null
      ? t('plan.discount', { percent: formatPercent(discountPercent, locale) })
      : null;
  const freeTrialLabel =
    plan.freeTrial == null
      ? null
      : t('plan.freeTrial', {
          period: t(getFreeTrialPeriodLabelKey(plan.freeTrial.periodUnit), {
            count: plan.freeTrial.periodNumberOfUnits,
          }),
        });

  return (
    <RadioGroup.Item
      value={plan.identifier}
      // 라디오 루트가 글자를 묶어 읽지 않는 기기에서도 값까지 읽히게 한다
      accessibilityLabel={compact([
        label,
        discountLabel,
        freeTrialLabel,
        `${plan.priceString}${periodLabel}`,
        monthlyEquivalent,
      ]).join(', ')}
      className={cn(PLAN_OPTION_CLASS_NAME, selectedPlanId === plan.identifier && 'border-accent')}
    >
      {/* 이름 아래 값이 제 줄을 갖는다. 긴 통화 표시와 큰 글자도 이름을 밀지 않는다 */}
      <VStack flex={1} gap={2}>
        <HStack align="center" className="min-h-6 flex-wrap gap-x-2 gap-y-1">
          <Text size="b2" weight="bold">
            {label}
          </Text>
          {discountLabel != null && <PlanChip>{discountLabel}</PlanChip>}
          {freeTrialLabel != null && (
            <PlanChip testID="subscription-plan-free-trial">{freeTrialLabel}</PlanChip>
          )}
        </HStack>
        <HStack align="baseline" className="flex-wrap gap-x-2">
          <HStack align="baseline" gap={2}>
            {/* 가장 큰 가격은 실제 청구액이어야 한다(App Store 3.1.2) */}
            <Text size="t3" weight="bold" className="tabular-nums">
              {plan.priceString}
            </Text>
            <Text size="b4" color="muted">
              {periodLabel}
            </Text>
          </HStack>
          {monthlyEquivalent != null && (
            <Text size="b4" color="muted" className="tabular-nums">
              {monthlyEquivalent}
            </Text>
          )}
        </HStack>
      </VStack>
      <Radio />
    </RadioGroup.Item>
  );
}

/** 이름은 바로 보이고 값 자리만 비운다. 두 줄의 높이가 받은 뒤와 같다 */
function PlanOptionLoading({ label }: { label: string }) {
  return (
    <HStack className={PLAN_OPTION_CLASS_NAME}>
      <VStack flex={1} gap={2}>
        <HStack align="center" className="min-h-6">
          <Text size="b2" weight="bold">
            {label}
          </Text>
        </HStack>
        <TextSkeleton size="t3" className="w-28" />
      </VStack>
      <Skeleton className="size-6 rounded-full" />
    </HStack>
  );
}
PlanOption.Loading = PlanOptionLoading;

/** Chip도 Pressable이라 그대로 두면 칩 자리 탭을 가로채 요금제가 골라지지 않는다 */
function PlanChip({
  children,
  ...props
}: Omit<ComponentProps<typeof Chip>, 'variant' | 'className' | 'pointerEvents'>) {
  return (
    <Chip size="sm" variant="soft" className="self-center" pointerEvents="none" {...props}>
      <Chip.Label>{children}</Chip.Label>
    </Chip>
  );
}

/** 안내를 실제로 보였을 때 관측을 남긴다(앱 실행마다 코드별 한 번) */
function StoreUnavailableFailure({
  unavailable,
  onRetry,
}: {
  unavailable: StoreUnavailable;
  onRetry: () => void;
}) {
  const reportStoreUnavailable = useReportStoreUnavailable();

  useEffect(() => {
    reportStoreUnavailable(unavailable);
  }, [reportStoreUnavailable, unavailable]);

  return (
    <SubscriptionResult.Failure
      placement="inline"
      failure={getSubscriptionStoreUnavailableFailure(unavailable)}
      onRetry={onRetry}
    />
  );
}

/** 스토어를 쓸 수 없다는 안내를 보였을 때 등급에 맞게 로그나 Sentry 메시지를 남긴다 */
function useReportStoreUnavailable() {
  const errorReporter = useErrorReporter();
  const logger = useLogger();

  return ({ kind, diagnosticCode }: StoreUnavailable) => {
    const reportedCodes = reportedStoreUnavailableCodes.get(errorReporter) ?? new Set<string>();
    if (reportedCodes.has(diagnosticCode)) {
      return;
    }
    reportedCodes.add(diagnosticCode);
    reportedStoreUnavailableCodes.set(errorReporter, reportedCodes);

    match(getStoreUnavailableReport(kind, { isDebugBuild: __DEV__ }))
      .with({ channel: 'log' }, () =>
        logger.warn(SUBSCRIPTION_LOG_EVENT.STORE_UNAVAILABLE, { kind, errorCode: diagnosticCode }),
      )
      .with({ channel: 'event' }, ({ severity }) =>
        errorReporter.captureMessage(ERROR_REPORT_MESSAGES.SUBSCRIPTION_STORE_UNAVAILABLE, {
          feature: 'subscription',
          severity,
          errorCode: diagnosticCode,
        }),
      )
      .exhaustive();
  };
}
