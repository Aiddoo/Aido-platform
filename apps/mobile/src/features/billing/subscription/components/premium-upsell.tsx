import type { PlanHorizonFeatureKey, PlanLimitFeatureKey } from '@aido/api/vocabulary';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  BottomSheet,
  Button,
  HStack,
  Meter,
  QueryErrorBoundary,
  QueryErrorFallback,
  Text,
  TextButton,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Skeleton, Surface } from 'heroui-native';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

import { EntitlementPolicy } from '../domains/entitlement.model';
import type { EntitlementFeature } from '../domains/feature-quota.model';
import { useFormatPlanValue } from '../hooks/use-format-plan-value';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getLockedDescriptionKey } from '../utils/upsell.view-model';
import { PremiumFeatureIcon } from './premium-feature-icon';

interface PremiumUpsellProps {
  feature: EntitlementFeature;
  title: string;
  /** 부른 쪽이 상황을 직접 설명하면 사용량·숫자 대신 이 글을 보여 준다 */
  description?: string | undefined;
}

/** 한도·잠긴 기능 안내 시트의 내용. 버튼은 시트 아래에 고정되는 `PremiumUpsell.Actions`이고, 열 때 값이 굳는 overlay라 사용량은 내용이 직접 읽는다 */
export function PremiumUpsell({ feature, title, description }: PremiumUpsellProps) {
  return (
    <VStack gap={20} testID="premium-upsell-sheet">
      <VStack gap={12} align="center">
        <PremiumFeatureIcon feature={feature} />
        <BottomSheet.Title>{title}</BottomSheet.Title>
        {description != null && <BottomSheet.Description>{description}</BottomSheet.Description>}
      </VStack>

      {/* 숫자를 못 읽어도 제목과 버튼만으로 안내는 끝나 자리를 비운다 */}
      {description == null && (
        <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
          <Suspense fallback={<PremiumUpsell.Loading feature={feature} />}>
            <PremiumUpsell.Unlock feature={feature} />
          </Suspense>
        </QueryErrorBoundary>
      )}
    </VStack>
  );
}

interface PremiumUpsellAlternativeAction {
  label: string;
  onPress: () => void;
}

export interface PremiumUpsellActionsProps {
  /** 무료로 할 수 있는 다른 길. 있으면 주 버튼이 되고 프리미엄 보기는 글자 버튼으로 내려간다 */
  alternativeAction?: PremiumUpsellAlternativeAction | undefined;
  onSubscribe: () => void;
  onClose: () => void;
}

function PremiumUpsellActions({
  alternativeAction,
  onSubscribe,
  onClose,
}: PremiumUpsellActionsProps) {
  const { t } = useTranslation('subscription');

  if (alternativeAction == null) {
    return (
      <VStack gap={12}>
        <Button onPress={onSubscribe} testID="premium-upsell-cta">
          {t('upsell.viewPremium')}
        </Button>
        <TextButton onPress={onClose}>{t('upsell.later')}</TextButton>
      </VStack>
    );
  }

  return (
    <VStack gap={12}>
      <Button onPress={alternativeAction.onPress}>{alternativeAction.label}</Button>
      <TextButton onPress={onSubscribe} testID="premium-upsell-cta">
        {t('upsell.viewPremium')}
      </TextButton>
    </VStack>
  );
}
PremiumUpsell.Actions = PremiumUpsellActions;

/** 잠긴 기능은 무엇을 여는지, 한도 기능은 사용량과 "무료 → 프리미엄" 숫자, 기간 기능은 그 숫자만 보여 준다 */
function PremiumUpsellUnlock({ feature }: { feature: EntitlementFeature }) {
  const { t } = useTranslation('subscription');

  return match(feature)
    .with('AI_REPORT', 'AI_SUGGESTION', 'CUSTOM_REMINDER_TIME', 'APP_ICON', (lockedFeature) => (
      <BottomSheet.Description>{t(getLockedDescriptionKey(lockedFeature))}</BottomSheet.Description>
    ))
    .with('AI_PARSE', 'VOICE_NOTE', 'CHEER', 'NUDGE', 'FRIEND', 'TODO_CATEGORY', (limitFeature) => (
      <VStack gap={16}>
        <Usage feature={limitFeature} />
        <Comparison feature={limitFeature} />
      </VStack>
    ))
    .with('CALENDAR_IMPORT', (horizonFeature) => <Comparison feature={horizonFeature} />)
    .exhaustive();
}
PremiumUpsell.Unlock = PremiumUpsellUnlock;

/** 막대는 다 썼을 때만 있어 자리를 잡지 않는다 */
function PremiumUpsellLoading({ feature }: { feature: EntitlementFeature }) {
  return (
    <VStack accessibilityState={{ busy: true }}>
      {match(feature)
        .with('AI_REPORT', 'AI_SUGGESTION', 'CUSTOM_REMINDER_TIME', 'APP_ICON', () => (
          <TextSkeleton size="b3" className="w-48 self-center" />
        ))
        .with(
          'AI_PARSE',
          'VOICE_NOTE',
          'CHEER',
          'NUDGE',
          'FRIEND',
          'TODO_CATEGORY',
          'CALENDAR_IMPORT',
          () => <Skeleton className="h-16 rounded-3xl" />,
        )
        .exhaustive()}
    </VStack>
  );
}
PremiumUpsell.Loading = PremiumUpsellLoading;

/** 기간마다 다시 생기는 한도를 다 썼을 때만 막대와 다시 생기는 날을 보여 준다 */
function Usage({ feature }: { feature: PlanLimitFeatureKey }) {
  const { t } = useTranslation('subscription');
  const { locale } = useDateFormatContext();
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();
  const { type } = EntitlementPolicy.getQuotaStatus(entitlements, feature, now);
  const usage = EntitlementPolicy.findUsage(entitlements, feature, now);

  if (type !== 'used-up' || usage == null) {
    return null;
  }

  const refill = formatRefillSentence(entitlements, feature, now);

  return (
    <VStack gap={8}>
      <Meter
        value={usage.used}
        maximum={usage.limit}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <HStack gap={8} justify="between" align="center">
        <Text size="e1" color="muted" className="tabular-nums">
          {t('upsell.usage', {
            used: formatCount(usage.used, locale),
            limit: formatCount(usage.limit, locale),
          })}
        </Text>
        {refill != null && (
          <Text size="e1" weight="semibold" color="muted" align="end" className="flex-1">
            {refill}
          </Text>
        )}
      </HStack>
    </VStack>
  );
}

function Comparison({ feature }: { feature: PlanLimitFeatureKey | PlanHorizonFeatureKey }) {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { free, premium } = EntitlementPolicy.getPlanFeatureComparison(entitlements, feature);
  const formatPlanValue = useFormatPlanValue();

  return (
    <Surface variant="secondary" className="flex-row items-center gap-3">
      <VStack flex={1} gap={2} align="center">
        <Text size="e1" color="muted">
          {t('upsell.free')}
        </Text>
        <Text size="b3" weight="bold">
          {formatPlanValue(free)}
        </Text>
      </VStack>
      <ArrowRightIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-muted"
      />
      <VStack flex={1} gap={2} align="center">
        <Text size="e1" color="muted">
          {t('upsell.premium')}
        </Text>
        <Text size="b3" weight="bold" color="accent">
          {formatPlanValue(premium)}
        </Text>
      </VStack>
    </Surface>
  );
}
