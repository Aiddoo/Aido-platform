import { useTrack } from '@src/shared/analytics';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useScreenName } from '@src/shared/hooks/use-screen-name';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Button, Text, TextSkeleton, useConfirmBottomSheet } from '@src/shared/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { match } from 'ts-pattern';

import { SubscriptionOfferingPolicy } from '../domains/subscription-offering.model';
import { type SubscriptionPlan } from '../domains/subscription-plan.model';
import { SubscriptionPlanPolicy } from '../domains/subscription-plan.model';
import { useOpenSubscriptionInquiry } from '../hooks/use-open-subscription-inquiry';
import { useSelectedPlanId } from '../hooks/use-subscription-params';
import { usePurchaseMutationOptions } from '../queries/subscription.mutations';
import { useGetOfferingsQueryOptions } from '../queries/subscription.queries';
import { getSubscriptionActionFailure } from '../utils/subscription-failure.view-model';
import {
  getFreeTrialPeriodLabelKey,
  getPlanPriceLabelKey,
} from '../utils/subscription-label.view-model';
import { SubscriptionOfflineActionsNotice } from './subscription-offline-actions-notice';

interface PurchaseButtonProps {
  /** 스토어 결제가 끝났다. 서버 반영을 기다리지 않고 방금 산 요금제로 다음 화면을 그린다 */
  onPurchased: (purchase: { plan: SubscriptionPlan; isUpgradeFromReward: boolean }) => void;
}

export function PurchaseButton({ onPurchased }: PurchaseButtonProps) {
  const { t } = useTranslation('subscription');
  const purchaseMutationOptions = usePurchaseMutationOptions();
  const offerPurchaseInquiry = useOfferPurchaseInquiry();
  const purchase = useMutation({
    ...purchaseMutationOptions,
    // 결제가 끝나면 이 버튼이 구독자 화면에 자리를 내준다. mutate 콜백은 그때 불리지 않아 mutation 단계에서 잇는다
    onSuccess: (result, plan, ...rest) => {
      purchaseMutationOptions.onSuccess?.(result, plan, ...rest);
      onPurchased({ plan, isUpgradeFromReward: result.isUpgradeFromReward });
    },
    onError: (error, ...rest) => {
      purchaseMutationOptions.onError?.(error, ...rest);
      offerPurchaseInquiry(error);
    },
  });
  const isOnline = useIsOnline();
  const { selectedPlan, isPlanLoading, isPlanFetching, refetchPlans } = useSelectedPlan();
  const freeTrial = selectedPlan?.freeTrial ?? null;

  // isPending은 다음 렌더에야 바뀌어 같은 프레임의 두 번째 탭이 결제 창을 한 번 더 연다
  const handlePurchase = useSingleTap(() => {
    if (selectedPlan == null || purchase.isPending) {
      return;
    }
    purchase.mutate(selectedPlan);
  });

  // 살 상품이 없으면 눌러도 소용없는 구독 버튼 대신 상품을 다시 받는다. 오프라인은 연결되면 저절로 이어진다
  if (selectedPlan == null && !isPlanLoading && isOnline) {
    return <PurchaseButton.RetryPlans onPress={() => refetchPlans()} isLoading={isPlanFetching} />;
  }

  return (
    <>
      {!isOnline && <SubscriptionOfflineActionsNotice className="pb-2" />}
      <Button
        onPress={handlePurchase}
        isLoading={purchase.isPending}
        isDisabled={selectedPlan == null || purchase.isPending || !isOnline}
        testID="subscription-purchase"
      >
        {t(getPurchaseLabelKey(selectedPlan), {
          period:
            freeTrial == null
              ? undefined
              : t(getFreeTrialPeriodLabelKey(freeTrial.periodUnit), {
                  count: freeTrial.periodNumberOfUnits,
                }),
        })}
      </Button>
      {/* "무료"만 크게 보이지 않게 버튼 바로 아래에 금액·주기·해지를 함께 둔다(App Store 3.1.2) */}
      <PurchaseDisclosure />
    </>
  );
}

function PurchaseButtonRetryPlans({
  onPress,
  isLoading,
}: {
  onPress: () => void;
  isLoading: boolean;
}) {
  const { t } = useTranslation('common');
  const { trackEvent } = useTrack();
  const screenName = useScreenName();

  return (
    <Button
      onPress={() => {
        trackEvent('error_fallback_retry_tapped', { screen_name: screenName });
        onPress();
      }}
      isLoading={isLoading}
      isDisabled={isLoading}
      testID="subscription-retry-plans"
    >
      {t('actions.retry')}
    </Button>
  );
}
PurchaseButton.RetryPlans = PurchaseButtonRetryPlans;

/** 요금제를 받는 동안 잠긴 버튼과 약관 줄 자리를 그대로 잡는다 */
function PurchaseButtonLoading() {
  const { t } = useTranslation('subscription');

  return (
    <>
      <Button isDisabled>{t('paywall.subscribeButton')}</Button>
      <TextSkeleton size={DISCLOSURE_TEXT_SIZE} className="mt-2 w-56 self-center" />
    </>
  );
}
PurchaseButton.Loading = PurchaseButtonLoading;

const DISCLOSURE_TEXT_SIZE = 'e1';

/** 체험이 있든 없든 같은 한 줄로 그리고, 요금제를 받는 동안에도 그 줄을 잡아 둬 하단 바 높이가 바뀌지 않는다 */
function PurchaseDisclosure() {
  const { t } = useTranslation('subscription');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const { selectedPlan, isPlanLoading } = useSelectedPlan();

  if (selectedPlan == null) {
    // 오프라인으로 멈춘 조회는 로딩이 아니라 자리를 잡지 않는다. 버튼 위 오프라인 안내가 대신 알린다
    return isPlanLoading ? (
      <TextSkeleton size={DISCLOSURE_TEXT_SIZE} className="mt-2 w-56 self-center" />
    ) : null;
  }

  const price = t(getPlanPriceLabelKey(selectedPlan.planType), {
    price: selectedPlan.priceString,
  });
  const trialEndDateKey = SubscriptionPlanPolicy.findFreeTrialEndDateKey(selectedPlan, todayKey);

  return (
    <Text
      size={DISCLOSURE_TEXT_SIZE}
      color="muted"
      align="center"
      className="pt-2"
      testID={
        trialEndDateKey == null
          ? 'subscription-renewal-disclosure'
          : 'subscription-trial-disclosure'
      }
    >
      {trialEndDateKey == null
        ? t('paywall.renewalDisclosure', { price })
        : t('paywall.trialDisclosure', {
            date: formatYearAwareDateKeyLabel(trialEndDateKey, todayKey, dateFormatContext),
            price,
          })}
    </Text>
  );
}

/** 요금제 자리의 경계 밖이라 실패를 던지지 않는다. 요금제를 받기 전에는 버튼만 잠긴다 */
function useSelectedPlan() {
  const [planId] = useSelectedPlanId();
  const {
    data: availability,
    isLoading: isPlanLoading,
    isFetching: isPlanFetching,
    refetch: refetchPlans,
  } = useQuery({
    ...useGetOfferingsQueryOptions(),
    throwOnError: false,
  });
  const selectedPlan =
    availability?.status === 'available'
      ? SubscriptionOfferingPolicy.findSelectedPlan(availability.offering, planId)
      : null;

  return { selectedPlan, isPlanLoading, isPlanFetching, refetchPlans };
}

/** 돈이 빠져나갔을 수도 있는 결제 실패는 지나가는 토스트 대신 확인 시트로 문의할 길을 남긴다 */
function useOfferPurchaseInquiry() {
  const { t } = useTranslation(['subscription', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();
  const openInquiry = useOpenSubscriptionInquiry();

  return (error: unknown) => {
    const failure = getSubscriptionActionFailure('purchase', error);
    if (failure.type !== 'contactSupport') {
      return;
    }
    // 확인 시트가 닫힐 때까지 구매 버튼이 돌지 않게 기다리지 않는다
    confirmBottomSheet
      .openAsync({
        title: t(failure.titleKey),
        description: t(failure.descriptionKey),
        cancelLabel: t('common:actions.close'),
        confirmLabel: t('subscription:failure.contactSupport'),
      })
      .then((shouldContactSupport) => {
        if (shouldContactSupport) {
          openInquiry(failure);
        }
      })
      .catch(noop);
  };
}

/** 고른 요금제가 버튼 글자가 된다. 요금제를 받기 전에는 잠긴 버튼에 일반 문구를 둔다 */
function getPurchaseLabelKey(plan: SubscriptionPlan | null) {
  if (plan == null) {
    return 'paywall.subscribeButton' as const;
  }
  if (SubscriptionPlanPolicy.hasFreeTrial(plan)) {
    return 'paywall.startFreeTrial' as const;
  }
  return match(plan.planType)
    .with('annual', () => 'paywall.startAnnual' as const)
    .with('monthly', () => 'paywall.startMonthly' as const)
    .exhaustive();
}
