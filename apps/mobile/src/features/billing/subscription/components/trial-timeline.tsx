import { PREMIUM_TRIAL_ENDING_NOTICE_DAYS } from '@aido/api/vocabulary';
import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useTrackView } from '@src/shared/analytics';
import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, SettingsListGroup, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Separator, Surface } from 'heroui-native';
import {
  type ComponentProps,
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { SubscriptionOfferingPolicy } from '../domains/subscription-offering.model';
import { SubscriptionPlanPolicy } from '../domains/subscription-plan.model';
import { useSelectedPlanId } from '../hooks/use-subscription-params';
import { useGetOfferingsQueryOptions } from '../queries/subscription.queries';
import { formatPlanAmount } from '../utils/plan-price.view-model';
import { getPlanPriceLabelKey } from '../utils/subscription-label.view-model';
import { findTrialSchedule, shouldBuzzOnTrialSchedule } from '../utils/trial-schedule.view-model';

/** 요금제를 바꿔 일정이 나타나고 사라질 때 아래 내용이 툭 밀리지 않게 짧게 비친다 */
const TIMELINE_ENTERING = FadeIn.duration(ANIMATION.durationMs.fast).reduceMotion(
  ReduceMotion.System,
);
const TIMELINE_EXITING = FadeOut.duration(ANIMATION.durationMs.fast).reduceMotion(
  ReduceMotion.System,
);

interface TrialTimelineProps extends Omit<ComponentProps<typeof Surface>, 'children'> {
  /** 일정 아래 알림 칸. 알림일은 요금제가 정하고 알림 켜기는 billing이 모르는 기능이라 화면이 그려 준다 */
  children: (reminderDateKey: DateKey) => ReactNode;
}

/** 체험 요금제를 골랐을 때 결제까지의 예상 날짜를 한 줄씩 보여 준다(App Store 3.1.2: 체험 기간·뒤 금액·해지). 실제 날짜는 결제 뒤 서버 영수증이 보여 준다 */
export function TrialTimeline({ children, className, ...props }: TrialTimelineProps) {
  const { t } = useTranslation(['subscription', 'common']);
  const [planId] = useSelectedPlanId();
  const { data: availability } = useSuspenseQuery(useGetOfferingsQueryOptions());
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const haptics = useHaptics();
  const wasVisibleRef = useRef<boolean | null>(null);
  const plan =
    availability.status === 'available'
      ? SubscriptionOfferingPolicy.findSelectedPlan(availability.offering, planId)
      : null;
  const schedule = plan == null ? null : findTrialSchedule(plan, todayKey);
  const visiblePlanType = schedule == null ? null : (plan?.planType ?? null);

  // 요금제를 오가며 다시 보여도 페이월을 본 한 번만 센다. 처음 보인 요금제를 남긴다
  useTrackView(
    visiblePlanType == null
      ? null
      : { key: 'paywall', event: ['trial_timeline_viewed', { plan_type: visiblePlanType }] },
  );

  useEffect(() => {
    const isVisible = visiblePlanType != null;
    if (shouldBuzzOnTrialSchedule(wasVisibleRef.current, isVisible)) {
      haptics.impact('light');
    }
    wasVisibleRef.current = isVisible;
  }, [haptics, visiblePlanType]);

  if (plan == null || schedule == null) {
    return null;
  }
  const { reminderDateKey, chargeDateKey } = schedule;
  const formatDate = (dateKey: DateKey) =>
    formatYearAwareDateKeyLabel(dateKey, todayKey, dateFormatContext);
  const price = t(getPlanPriceLabelKey(plan.planType), { price: plan.priceString });
  const amountDueToday = formatPlanAmount(plan, SubscriptionPlanPolicy.getAmountDueToday(plan));

  return (
    <Animated.View entering={TIMELINE_ENTERING} exiting={TIMELINE_EXITING}>
      <Surface className={cn('gap-3', className)} testID="subscription-trial-timeline" {...props}>
        <Text size="b2" weight="bold" accessibilityRole="header">
          {t('trialTimeline.title')}
        </Text>

        <VStack>
          <ScheduleRow marker="reached">
            <When>{t('common:relativeDay.today')}</When>
            <What>{t('trialTimeline.start', { amount: amountDueToday })}</What>
          </ScheduleRow>
          {reminderDateKey != null && (
            <ScheduleRow marker="upcoming">
              <When>{formatDate(reminderDateKey)}</When>
              <What>{t('trialTimeline.reminder', { days: PREMIUM_TRIAL_ENDING_NOTICE_DAYS })}</What>
            </ScheduleRow>
          )}
          <ScheduleRow marker="last">
            <When>{formatDate(chargeDateKey)}</When>
            <What>{t('trialTimeline.charge', { price })}</What>
            <Text size="b4" color="muted">
              {t('trialTimeline.cancelHint', { date: formatDate(chargeDateKey) })}
            </Text>
          </ScheduleRow>
        </VStack>

        {reminderDateKey != null && (
          <>
            <Separator />
            {children(reminderDateKey)}
          </>
        )}
      </Surface>
    </Animated.View>
  );
}

/** 체험이 가능한 첫 방문자에게 일정이 늦게 끼어들어 아래가 밀리지 않게 같은 자리를 잡는다 */
function TrialTimelineLoading({
  className,
  ...props
}: Omit<ComponentProps<typeof Surface>, 'children'>) {
  const { t } = useTranslation('subscription');

  return (
    <Surface accessibilityState={{ busy: true }} className={cn('gap-3', className)} {...props}>
      <Text size="b2" weight="bold">
        {t('trialTimeline.title')}
      </Text>

      <VStack>
        <ScheduleRow marker="reached">
          <TextSkeleton size="b4" className="w-10" />
          <TextSkeleton size="b2" className="w-28" />
        </ScheduleRow>
        <ScheduleRow marker="upcoming">
          <TextSkeleton size="b4" className="w-16" />
          <TextSkeleton size="b2" className="w-24" />
        </ScheduleRow>
        <ScheduleRow marker="last">
          <TextSkeleton size="b4" className="w-16" />
          <TextSkeleton size="b2" className="w-36" />
          <TextSkeleton size="b4" className="w-52" />
        </ScheduleRow>
      </VStack>

      <Separator />
      <SettingsListGroup.Toggle.Loading hasDescription />
    </Surface>
  );
}
TrialTimeline.Loading = TrialTimelineLoading;

interface ScheduleRowProps extends PropsWithChildren {
  /** 오늘 시작한 일은 채운 점, 앞으로 올 일은 빈 점이다. 마지막 줄은 아래로 잇는 실이 없다 */
  marker: 'reached' | 'upcoming' | 'last';
}

function ScheduleRow({ marker, children }: ScheduleRowProps) {
  const isLast = marker === 'last';

  return (
    <HStack gap={12}>
      <VStack align="center" className="pt-1">
        <Box
          className={cn(
            'size-3 rounded-full border-2 border-accent',
            marker === 'reached' && 'bg-accent',
          )}
        />
        {!isLast && <Box className="w-0.5 flex-1 bg-thread" />}
      </VStack>
      <VStack flex={1} className={cn(!isLast && 'pb-3')}>
        {children}
      </VStack>
    </HStack>
  );
}

function When({ children }: PropsWithChildren) {
  return (
    <Text size="b4" weight="semibold" color="muted" className="tabular-nums">
      {children}
    </Text>
  );
}

function What({ children }: PropsWithChildren) {
  return (
    <Text size="b2" weight="bold" className="tabular-nums">
      {children}
    </Text>
  );
}
