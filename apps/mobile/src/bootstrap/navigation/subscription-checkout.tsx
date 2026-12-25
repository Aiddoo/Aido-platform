import { AmountDueToday } from '@src/features/billing/subscription/components/amount-due-today';
import { BenefitCarousel } from '@src/features/billing/subscription/components/benefit-carousel';
import { Paywall } from '@src/features/billing/subscription/components/paywall';
import { PlanComparisonTable } from '@src/features/billing/subscription/components/plan-comparison-table';
import { PlanPicker } from '@src/features/billing/subscription/components/plan-picker';
import { PremiumNotice } from '@src/features/billing/subscription/components/premium-notice';
import { PurchaseButton } from '@src/features/billing/subscription/components/purchase-button';
import { RestorePurchaseButton } from '@src/features/billing/subscription/components/restore-purchase-button';
import { SubscriptionOfflineActionsNotice } from '@src/features/billing/subscription/components/subscription-offline-actions-notice';
import { SubscriptionReceipt } from '@src/features/billing/subscription/components/subscription-receipt';
import { SubscriptionResult } from '@src/features/billing/subscription/components/subscription-result';
import { SubscriptionWelcome } from '@src/features/billing/subscription/components/subscription-welcome';
import { TrialTimeline } from '@src/features/billing/subscription/components/trial-timeline';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import type { SubscriptionPlan } from '@src/features/billing/subscription/domains/subscription-plan.model';
import { useCheckoutRoute } from '@src/features/billing/subscription/hooks/use-checkout-route';
import { useOpenSubscriptionManagement } from '@src/features/billing/subscription/hooks/use-open-subscription-management';
import { useSubscriptionParams } from '@src/features/billing/subscription/hooks/use-subscription-params';
import { useSuspenseSubscriptionReceipt } from '@src/features/billing/subscription/hooks/use-suspense-subscription-receipt';
import {
  selectHasFullAccess,
  useGetEntitlementsQueryOptions,
} from '@src/features/billing/subscription/queries/entitlement.queries';
import { useGetOfferingsQueryOptions } from '@src/features/billing/subscription/queries/subscription.queries';
import type { SubscriptionView } from '@src/features/billing/subscription/schemas/subscription-params.schema';
import { getSubscriptionLoadFailure } from '@src/features/billing/subscription/utils/subscription-failure.view-model';
import {
  selectIsNeverSubscribed,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { PushPermissionToggle } from '@src/features/notification/components/push-permission-toggle';
import { useTrack } from '@src/shared/analytics';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  DashedDivider,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReadableContent,
  SafeAreaScrollView,
  ScallopedContainer,
  SettingsListGroup,
  Spacing,
  StyledSafeAreaView,
  Text,
  VStack,
} from '@src/shared/ui';
import { usePrefetchQuery, useQuery, useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type PropsWithChildren, type ReactNode, Suspense } from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

type CheckoutStepContexts = {
  status: Record<string, never>;
  welcome: { plan: SubscriptionPlan; purchasedOn: DateKey; hadRewardOnly: boolean };
};

/** 결제가 끝나면 서버 반영과 상관없이 방금 산 요금제로 시작 화면을 보여 주고, 뒤로 가기로 결제 화면에 돌아가지 않는다 */
export function SubscriptionCheckout() {
  const { trackEvent } = useTrack();
  const todayKey = useTodayKey();
  const stepper = useStepper<CheckoutStepContexts>({
    id: 'premium-checkout',
    initial: { step: 'status' },
    onStepChange: ({ step }) => trackEvent('checkout_step_viewed', { step }),
  });
  // 링크로 바로 열어 돌아갈 화면이 없으면 이용 중 화면으로 바꾼다
  const finishWelcome = useGoBack({ onFallback: () => stepper.history.replace('status') });

  return (
    <stepper.Render
      status={({ history }) => (
        <SubscriptionCheckout.Status
          onPurchased={({ plan, hadRewardOnly }) =>
            history.replace('welcome', { plan, purchasedOn: todayKey, hadRewardOnly })
          }
        />
      )}
      welcome={({ context }) => (
        <SubscriptionCheckout.Welcome {...context} onDone={finishWelcome} />
      )}
    />
  );
}

interface PurchaseFlowProps {
  onPurchased: (purchase: { plan: SubscriptionPlan; hadRewardOnly: boolean }) => void;
}

function SubscriptionCheckoutStatus({ onPurchased }: PurchaseFlowProps) {
  // 권한과 내 정보는 서로 몰라 한 번에 시작한다. 영수증은 같은 내 정보 캐시를 읽는다
  const [{ data: entitlements }] = useSuspenseQueries({
    queries: [useGetEntitlementsQueryOptions(), useGetMeQueryOptions()],
  });
  const receipt = useSuspenseSubscriptionReceipt();
  const [{ view }] = useSubscriptionParams();

  // 보상 기간만 있으면 요금제를 보여 주고, 영수증은 서버 값으로만 그려 스토어가 실패해도 이용 중인 사람은 본다
  return match({
    hasFullAccess: EntitlementPolicy.hasFullAccess(entitlements),
    canSubscribe: receipt.primaryAction === 'subscribe',
    view,
  })
    .with({ canSubscribe: true, view: 'plans' }, { hasFullAccess: false }, () => (
      <SubscriptionCheckout.Plans onPurchased={onPurchased} />
    ))
    .with({ hasFullAccess: true }, () => <SubscriptionCheckout.Receipt />)
    .exhaustive();
}
SubscriptionCheckout.Status = SubscriptionCheckoutStatus;

function SubscriptionCheckoutPlans({ onPurchased }: PurchaseFlowProps) {
  // 혜택·요금제·비교표가 형제 경계라 서로를 기다리지 않게 한 번에 시작한다
  usePrefetchQuery(useGetEntitlementsQueryOptions());
  usePrefetchQuery(useGetOfferingsQueryOptions());
  // 아래 버튼이 상품을 다시 받으면 요금제 자리의 오류도 함께 풀린다
  const { dataUpdatedAt: plansUpdatedAt } = useQuery({
    ...useGetOfferingsQueryOptions(),
    throwOnError: false,
  });

  return (
    <PlansScaffold
      testID="subscription-paywall"
      footer={<PurchaseButton onPurchased={onPurchased} />}
    >
      <PremiumNotice.GrantEnded className="mb-3" />

      <ScallopedContainer>
        <Box className="p-5">
          <Paywall />

          <Spacing size={20} />

          <Paywall.BlockedFeature className="mb-4" />

          <QueryErrorBoundary fallback={BenefitCarousel.Error}>
            <Suspense fallback={<BenefitCarousel.Loading />}>
              <BenefitCarousel />
            </Suspense>
          </QueryErrorBoundary>

          <Spacing size={24} />

          <QueryErrorBoundary fallback={PlanPicker.Error} resetKeys={[plansUpdatedAt]}>
            <Suspense fallback={<PlanPickerFallback />}>
              <VStack gap={16}>
                <PlanPicker />
                <AmountDueToday className="px-1" />
                <TrialTimeline reminder={TrialReminderToggle} />
              </VStack>
            </Suspense>
          </QueryErrorBoundary>

          <Spacing size={24} />
          <DashedDivider />
          <Spacing size={24} />

          <PlanComparisonHeading />

          <Spacing size={12} />

          <QueryErrorBoundary fallback={PlanComparisonTable.Error}>
            <Suspense fallback={<PlanComparisonTable.Loading />}>
              <PlanComparisonTable />
            </Suspense>
          </QueryErrorBoundary>
        </Box>
      </ScallopedContainer>

      <Spacing size={24} />

      <VStack className="items-center gap-2">
        <Paywall.RenewalNotice />
        <Paywall.Terms />
        <RestorePurchaseButton size="small" />
      </VStack>
    </PlansScaffold>
  );
}
SubscriptionCheckout.Plans = SubscriptionCheckoutPlans;

interface WelcomeProps {
  plan: SubscriptionPlan;
  purchasedOn: DateKey;
  hadRewardOnly: boolean;
  onDone: () => void;
}

function SubscriptionCheckoutWelcome({ plan, purchasedOn, hadRewardOnly, onDone }: WelcomeProps) {
  const { t } = useTranslation('subscription');

  return (
    <Box className="flex-1">
      <ScrollView className="flex-1 px-4" contentContainerClassName="pb-8">
        <StyledSafeAreaView edges={['left', 'right']}>
          <ReadableContent>
            <Spacing size={24} />

            <SubscriptionWelcome
              plan={plan}
              purchasedOn={purchasedOn}
              hadRewardOnly={hadRewardOnly}
              reminder={TrialReminderToggle}
            />
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>

      <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="px-4 pt-2 pb-4">
        <ReadableContent>
          <Button onPress={onDone} testID="subscription-welcome-done">
            {t('welcome.done')}
          </Button>
        </ReadableContent>
      </StyledSafeAreaView>
    </Box>
  );
}
SubscriptionCheckout.Welcome = SubscriptionCheckoutWelcome;

function SubscriptionCheckoutReceipt() {
  const { t } = useTranslation('subscription');
  const { primaryAction } = useSuspenseSubscriptionReceipt();
  const openSubscriptionManagement = useOpenSubscriptionManagement();
  const isOnline = useIsOnline();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const [pathname] = useCheckoutRoute();

  return (
    <SafeAreaScrollView className="flex-1 px-4">
      <ReadableContent>
        <Spacing size={16} />

        <PremiumNotice className="mb-3" />

        <SubscriptionReceipt />

        <Spacing size={16} />

        {match(primaryAction)
          .with('subscribe', () => (
            <Button
              onPress={() =>
                push({
                  pathname,
                  params: { view: 'plans' satisfies SubscriptionView },
                })
              }
            >
              {t('subscriber.subscribeAfterGrantButton')}
            </Button>
          ))
          .with('manage', () => (
            <Button onPress={openSubscriptionManagement} variant="weak" color="dark">
              {t('subscriber.manageButton')}
            </Button>
          ))
          .with(null, () => null)
          .exhaustive()}

        <Spacing size={16} />

        <VStack className="items-center gap-2">
          <RestorePurchaseButton size="medium" />
          {!isOnline && <SubscriptionOfflineActionsNotice />}
        </VStack>

        <Spacing size={32} />
      </ReadableContent>
    </SafeAreaScrollView>
  );
}
SubscriptionCheckout.Receipt = SubscriptionCheckoutReceipt;

/** 로딩은 곧 그릴 화면 모양을 미리 고른다. 이용 중인 사용자는 영수증, 그 밖에는 요금제 모양이다 */
function SubscriptionCheckoutLoading() {
  const isOnline = useIsOnline();
  const [{ view }] = useSubscriptionParams();
  const [pathname] = useCheckoutRoute();
  const { data: hasFullAccess } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectHasFullAccess,
  });
  // 권한을 아직 모르면 이용 중이라고 단정하지 않고 요금제 모양을 잡는다
  const isPlansShape = view === 'plans' || pathname === '/paywall' || hasFullAccess !== true;

  // 오프라인이면 조회가 멈춰 스켈레톤이 끝나지 않는다. 연결되면 멈춘 조회가 이어서 화면을 채운다
  if (!isOnline) {
    return (
      <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="flex-1">
        <ReadableContent className="flex-1 px-6">
          <SubscriptionResult.Offline target="receipt" />
        </ReadableContent>
      </StyledSafeAreaView>
    );
  }

  if (!isPlansShape) {
    return (
      <ScrollView className="flex-1 px-4" contentContainerClassName="pb-8" scrollEnabled={false}>
        <StyledSafeAreaView edges={['left', 'right']} accessibilityState={{ busy: true }}>
          <ReadableContent>
            <Spacing size={16} />
            <SubscriptionReceipt.Loading />
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>
    );
  }

  return (
    <PlansScaffold
      testID="subscription-paywall-skeleton"
      isScrollEnabled={false}
      footer={<PurchaseButton.Loading />}
    >
      <ScallopedContainer>
        <Box className="p-5">
          <Paywall />

          <Spacing size={20} />

          <Paywall.BlockedFeature.Loading className="mb-4" />

          <BenefitCarousel.Loading />

          <Spacing size={24} />

          <PlanPickerFallback />

          <Spacing size={24} />
          <DashedDivider />
          <Spacing size={24} />

          <PlanComparisonHeading />

          <Spacing size={12} />

          <PlanComparisonTable.Loading />
        </Box>
      </ScallopedContainer>
    </PlansScaffold>
  );
}
SubscriptionCheckout.Loading = SubscriptionCheckoutLoading;

function SubscriptionCheckoutError({ error, reset }: QueryErrorFallbackProps) {
  return (
    <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="flex-1">
      <ReadableContent className="flex-1 px-6">
        <SubscriptionResult.Failure
          failure={getSubscriptionLoadFailure('receipt', error)}
          onRetry={reset}
        />
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
SubscriptionCheckout.Error = SubscriptionCheckoutError;

interface PlansScaffoldProps extends PropsWithChildren {
  footer: ReactNode;
  isScrollEnabled?: boolean;
  testID: string;
}

/** 요금제 화면과 그 로딩이 같은 스크롤 영역·하단 버튼 자리를 쓴다 */
function PlansScaffold({ children, footer, isScrollEnabled = true, testID }: PlansScaffoldProps) {
  return (
    <Box className="flex-1" testID={testID}>
      <ScrollView
        className="flex-1 px-4"
        contentContainerClassName="pb-8"
        scrollEnabled={isScrollEnabled}
      >
        <StyledSafeAreaView edges={['left', 'right']}>
          <ReadableContent>
            <Spacing size={16} />

            {children}
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>

      <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="px-4 pt-2 pb-4">
        <ReadableContent>{footer}</ReadableContent>
      </StyledSafeAreaView>
    </Box>
  );
}

/** 요금제 조회 동안의 자리. 무료 체험을 처음 보는 사용자에게만 일정 카드 자리를 잡는다 */
function PlanPickerFallback() {
  const isOnline = useIsOnline();
  const { data: isNeverSubscribed } = useQuery({
    ...useGetMeQueryOptions(),
    select: selectIsNeverSubscribed,
  });

  // 오프라인 안내는 요금제 자리 하나가 맡는다
  if (!isOnline) {
    return <PlanPicker.Loading />;
  }

  return (
    <VStack gap={16}>
      <PlanPicker.Loading />
      <AmountDueToday.Loading className="px-1" />
      {/* 내 정보를 아직 모르면 체험 일정 자리를 잡지 않는다 */}
      {isNeverSubscribed === true && <TrialTimeline.Loading />}
    </VStack>
  );
}

function PlanComparisonHeading() {
  const { t } = useTranslation('subscription');

  return (
    <VStack gap={2}>
      <Text size="b2" weight="bold" shade={9}>
        {t('planComparison.title')}
      </Text>
      <Text size="e1" shade={6} lineBreakStrategyIOS="hangul-word">
        {t('planComparison.hint')}
      </Text>
    </VStack>
  );
}

/** billing은 알림 기능을 모르므로 체험 일정의 알림 칸은 화면이 알림 토글로 채운다 */
function TrialReminderToggle({ reminderDateKey }: { reminderDateKey: DateKey }) {
  const { t } = useTranslation('notification');
  const todayKey = useTodayKey();
  const date = formatYearAwareDateKeyLabel(reminderDateKey, todayKey, useDateFormatContext());

  return (
    // 권한·알림 설정을 못 읽어도 요금제와 결제는 그대로 보이게 이 칸만 숨긴다
    <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
      <Suspense fallback={<SettingsListGroup.Toggle.Loading hasDescription />}>
        <PushPermissionToggle
          source="paywall"
          label={t('billingReminder.label')}
          descriptions={{
            on: t('billingReminder.on', { date }),
            off: t('billingReminder.off', { date }),
          }}
          className="px-1 py-0"
        />
      </Suspense>
    </QueryErrorBoundary>
  );
}
