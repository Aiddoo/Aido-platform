import { usePurchasesSession } from '@src/bootstrap/providers/di-context';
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
import {
  EntitlementPolicy,
  type EntitlementSnapshot,
} from '@src/features/billing/subscription/domains/entitlement.model';
import type { SubscriptionPlan } from '@src/features/billing/subscription/domains/subscription-plan.model';
import { useCheckoutRoute } from '@src/features/billing/subscription/hooks/use-checkout-route';
import { useOpenSubscriptionManagement } from '@src/features/billing/subscription/hooks/use-open-subscription-management';
import { useResumableFeature } from '@src/features/billing/subscription/hooks/use-resumable-feature';
import { useSubscriptionParams } from '@src/features/billing/subscription/hooks/use-subscription-params';
import {
  selectHasFullAccess,
  useGetEntitlementsQueryOptions,
} from '@src/features/billing/subscription/queries/entitlement.queries';
import { useGetOfferingsQueryOptions } from '@src/features/billing/subscription/queries/subscription.queries';
import type { SubscriptionView } from '@src/features/billing/subscription/schemas/subscription-params.schema';
import { getPurchaseResumeLabelKey } from '@src/features/billing/subscription/utils/purchase-resume.view-model';
import { getSubscriptionLoadFailure } from '@src/features/billing/subscription/utils/subscription-failure.view-model';
import {
  getSubscriptionReceiptViewModel,
  type SubscriptionReceiptViewModel,
} from '@src/features/billing/subscription/utils/subscription-receipt.view-model';
import { findTrialSchedule } from '@src/features/billing/subscription/utils/trial-schedule.view-model';
import {
  selectIsNeverSubscribed,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { PushPermissionToggle } from '@src/features/notification/components/push-permission-toggle';
import { useTrack } from '@src/shared/analytics';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import {
  ActionBar,
  Box,
  Button,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReadableContent,
  SafeAreaScrollView,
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
  welcome: { plan: SubscriptionPlan; purchasedOn: DateKey; isUpgradeFromReward: boolean };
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
          onPurchased={({ plan, isUpgradeFromReward }) =>
            history.replace('welcome', { plan, purchasedOn: todayKey, isUpgradeFromReward })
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
  onPurchased: (purchase: { plan: SubscriptionPlan; isUpgradeFromReward: boolean }) => void;
}

function SubscriptionCheckoutStatus({ onPurchased }: PurchaseFlowProps) {
  const [{ data: entitlements }, { data: user }] = useSuspenseQueries({
    queries: [useGetEntitlementsQueryOptions(), useGetMeQueryOptions()],
  });
  const session = usePurchasesSession();
  const { currentTimezone } = useLocalDate();
  const now = useMinuteNow();
  const receipt = getSubscriptionReceiptViewModel(user, {
    isStoreConfigured: session.isConfigured(),
    now,
    timezone: currentTimezone,
  });
  const [{ view }] = useSubscriptionParams();

  // 보상 기간만 있으면 요금제를 보여 주고, 영수증은 서버 값으로만 그려 스토어가 실패해도 이용 중인 사람은 본다
  return match({
    hasFullAccess: EntitlementPolicy.hasFullAccess(entitlements),
    canSubscribe: receipt.primaryAction === 'subscribe',
    view,
  })
    .with({ canSubscribe: true, view: 'plans' }, { hasFullAccess: false }, () => (
      <SubscriptionCheckout.Plans onPurchased={onPurchased} entitlements={entitlements} now={now} />
    ))
    .with({ hasFullAccess: true }, () => (
      <SubscriptionCheckout.Receipt receipt={receipt} entitlements={entitlements} />
    ))
    .exhaustive();
}
SubscriptionCheckout.Status = SubscriptionCheckoutStatus;

interface SubscriptionCheckoutPlansProps extends PurchaseFlowProps {
  entitlements: EntitlementSnapshot;
  now: Instant;
}

function SubscriptionCheckoutPlans({
  onPurchased,
  entitlements,
  now,
}: SubscriptionCheckoutPlansProps) {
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
      <PremiumNotice.GrantEnded />

      <Paywall entitlements={entitlements} now={now} />

      <QueryErrorBoundary fallback={PlanPicker.Error} resetKeys={[plansUpdatedAt]}>
        <Suspense fallback={<PlanPickerFallback />}>
          <VStack gap={12}>
            <PlanPicker />
            <TrialTimeline>
              {(reminderDateKey) => (
                // 권한·알림 설정을 못 읽어도 요금제와 결제는 그대로 보이게 이 칸만 숨긴다
                <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
                  <Suspense fallback={<SettingsListGroup.Toggle.Loading hasDescription />}>
                    <TrialReminderToggle reminderDateKey={reminderDateKey} className="px-1 py-0" />
                  </Suspense>
                </QueryErrorBoundary>
              )}
            </TrialTimeline>
          </VStack>
        </Suspense>
      </QueryErrorBoundary>

      <VStack gap={12}>
        <PlanComparisonHeading />
        <PlanComparisonTable entitlements={entitlements} />
      </VStack>

      <VStack gap={8} align="center">
        <Paywall.RenewalNotice />
        <Paywall.Terms />
        <RestorePurchaseButton size="sm" />
      </VStack>
    </PlansScaffold>
  );
}
SubscriptionCheckout.Plans = SubscriptionCheckoutPlans;

interface WelcomeProps {
  plan: SubscriptionPlan;
  purchasedOn: DateKey;
  isUpgradeFromReward: boolean;
  onDone: () => void;
}

function SubscriptionCheckoutWelcome({
  plan,
  purchasedOn,
  isUpgradeFromReward,
  onDone,
}: WelcomeProps) {
  const { t } = useTranslation('subscription');
  const resumableFeature = useResumableFeature();
  const reminderDateKey = findTrialSchedule(plan, purchasedOn)?.reminderDateKey;

  return (
    <Box className="flex-1">
      <ScrollView className="flex-1 px-4" contentContainerClassName="pb-8">
        <StyledSafeAreaView edges={['left', 'right']}>
          <ReadableContent>
            <Spacing size={24} />

            <VStack gap={20} testID="subscription-welcome">
              <SubscriptionWelcome
                plan={plan}
                purchasedOn={purchasedOn}
                isUpgradeFromReward={isUpgradeFromReward}
              />

              {reminderDateKey != null && (
                <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
                  <SettingsListGroup>
                    <Suspense fallback={<SettingsListGroup.Toggle.Loading hasDescription />}>
                      <TrialReminderToggle reminderDateKey={reminderDateKey} />
                    </Suspense>
                  </SettingsListGroup>
                </QueryErrorBoundary>
              )}

              <SubscriptionWelcome.Quickstart />
            </VStack>
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>

      <ActionBar>
        <Button onPress={onDone} testID="subscription-welcome-done">
          {t(getPurchaseResumeLabelKey(resumableFeature))}
        </Button>
      </ActionBar>
    </Box>
  );
}
SubscriptionCheckout.Welcome = SubscriptionCheckoutWelcome;

interface SubscriptionCheckoutReceiptProps {
  receipt: SubscriptionReceiptViewModel;
  entitlements: EntitlementSnapshot;
}

function SubscriptionCheckoutReceipt({ receipt, entitlements }: SubscriptionCheckoutReceiptProps) {
  const { t } = useTranslation('subscription');
  const openSubscriptionManagement = useOpenSubscriptionManagement();
  const isOnline = useIsOnline();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const [pathname] = useCheckoutRoute();

  return (
    <SafeAreaScrollView className="flex-1 px-4">
      <ReadableContent>
        <Spacing size={16} />

        <PremiumNotice receipt={receipt} className="mb-3" />

        <SubscriptionReceipt receipt={receipt} entitlements={entitlements} />

        <Spacing size={12} />

        {match(receipt.primaryAction)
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
            <SettingsListGroup>
              <SettingsListGroup.Item
                label={t('subscriber.manageInStore')}
                onPress={openSubscriptionManagement}
              />
            </SettingsListGroup>
          ))
          .with(null, () => null)
          .exhaustive()}

        <Spacing size={16} />

        <VStack gap={8} align="center">
          <RestorePurchaseButton size="sm" />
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
        <ReadableContent className="flex-1">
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
      <Paywall.Loading />

      <PlanPickerFallback />

      <VStack gap={12}>
        <PlanComparisonHeading />
        <PlanComparisonTable.Loading />
      </VStack>
    </PlansScaffold>
  );
}
SubscriptionCheckout.Loading = SubscriptionCheckoutLoading;

function SubscriptionCheckoutError({ error, reset }: QueryErrorFallbackProps) {
  return (
    <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="flex-1">
      <ReadableContent className="flex-1">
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
            <VStack gap={24} className="pt-4">
              {children}
            </VStack>
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>

      <ActionBar>{footer}</ActionBar>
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
    <VStack gap={12}>
      <PlanPicker.Loading />
      {/* 내 정보를 아직 모르면 체험 일정 자리를 잡지 않는다 */}
      {isNeverSubscribed === true && <TrialTimeline.Loading />}
    </VStack>
  );
}

function PlanComparisonHeading() {
  const { t } = useTranslation('subscription');

  return (
    <VStack gap={2}>
      <Text size="b1" weight="bold" accessibilityRole="header">
        {t('planComparison.title')}
      </Text>
      <Text size="b4" color="muted">
        {t('planComparison.hint')}
      </Text>
    </VStack>
  );
}

/** billing은 알림 기능을 모르므로 체험 일정의 알림 칸은 화면이 알림 토글로 채운다 */
function TrialReminderToggle({
  reminderDateKey,
  className,
}: {
  reminderDateKey: DateKey;
  className?: string;
}) {
  const { t } = useTranslation('notification');
  const todayKey = useTodayKey();
  const date = formatYearAwareDateKeyLabel(reminderDateKey, todayKey, useDateFormatContext());

  return (
    <PushPermissionToggle
      source="paywall"
      label={t('billingReminder.label')}
      descriptions={{
        on: t('billingReminder.on', { date }),
        off: t('billingReminder.off', { date }),
      }}
      className={className}
    />
  );
}
