import type { PlanQuotaFeatureKey } from '@aido/api/vocabulary';
import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  HStack,
  Meter,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { Surface } from 'heroui-native';
import type { ComponentProps } from 'react';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useQuotaStatus } from '../hooks/use-quota-status';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';

/** 무료 요금제가 이번 달 남긴 횟수. 쓴 횟수는 구독 화면이 보인다 */
export function RemainingQuota() {
  const { t } = useTranslation('subscription');
  const aiParse = useQuotaStatus('AI_PARSE');
  const voiceNote = useQuotaStatus('VOICE_NOTE');

  if (aiParse.label == null && voiceNote.label == null) {
    return null;
  }
  const isAnyUsedUp = aiParse.type === 'used-up' || voiceNote.type === 'used-up';

  return (
    <Surface className="gap-4 p-4" testID="quota-summary">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.remainingTitle')}
      </Text>
      <QuotaRow feature="AI_PARSE" label={t('quota.aiParse')} />
      <QuotaRow feature="VOICE_NOTE" label={t('quota.voiceNote')} />
      <ViewPremiumButton variant={isAnyUsedUp ? 'primary' : 'secondary'} />
    </Surface>
  );
}

function RemainingQuotaLoading() {
  const { t } = useTranslation('subscription');

  return (
    <Surface className="gap-4 p-4" accessibilityState={{ busy: true }}>
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.remainingTitle')}
      </Text>
      <QuotaRow.Loading label={t('quota.aiParse')} />
      <QuotaRow.Loading label={t('quota.voiceNote')} />
      <ViewPremiumButton variant="secondary" />
    </Surface>
  );
}
RemainingQuota.Loading = RemainingQuotaLoading;

/** 받은 뒤와 같은 줄과 버튼 자리를 써서 실패해도 아래 메뉴가 움직이지 않는다 */
function RemainingQuotaError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['subscription', 'common']);

  return (
    <Surface className="gap-4 p-4">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.loadFailed')}
      </Text>
      <QuotaRow.Error label={t('quota.aiParse')} />
      <QuotaRow.Error label={t('quota.voiceNote')} />
      <Button size="md" variant="secondary" onPress={reset}>
        {t('common:actions.retry')}
      </Button>
    </Surface>
  );
}
RemainingQuota.Error = RemainingQuotaError;

function ViewPremiumButton({ variant }: Pick<ComponentProps<typeof Button>, 'variant'>) {
  const { t } = useTranslation('subscription');
  const navigate = useMyPageMenuNavigate();

  return (
    <Button
      size="md"
      variant={variant}
      onPress={() => navigate(SUBSCRIPTION_PATHNAME)}
      testID="plan-summary-see-premium"
    >
      {t('upsell.viewPremium')}
    </Button>
  );
}

interface QuotaRowProps {
  feature: PlanQuotaFeatureKey;
  label: string;
}

/** 글과 막대 모두 남은 만큼을 보인다. 다 쓴 항목만 주황으로 칠하고 다시 생기는 날을 붙인다 */
function QuotaRow({ feature, label }: QuotaRowProps) {
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());
  const { type, label: remainingLabel } = useQuotaStatus(feature);
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();

  if (snapshot == null || type === 'untracked') {
    return null;
  }
  const remainingCount = EntitlementPolicy.findRemainingCount(snapshot, feature);
  const limit = EntitlementPolicy.findLimit(snapshot, feature);
  if (remainingCount == null || limit == null) {
    return null;
  }

  const isUsedUp = type === 'used-up';
  const refill = isUsedUp ? formatRefillSentence(snapshot, feature, now) : null;

  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" weight="semibold" className="flex-1">
          {label}
        </Text>
        <Text
          size="b4"
          weight="semibold"
          color={isUsedUp ? 'accent' : 'muted'}
          className="tabular-nums"
        >
          {remainingLabel}
        </Text>
      </HStack>
      <Meter
        value={remainingCount}
        maximum={limit}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {refill != null && (
        <Text size="e1" weight="semibold" color="muted">
          {refill}
        </Text>
      )}
    </VStack>
  );
}

function QuotaRowLoading({ label }: Pick<QuotaRowProps, 'label'>) {
  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" weight="semibold" className="flex-1">
          {label}
        </Text>
        <TextSkeleton size="b4" className="w-12" />
      </HStack>
      <Meter
        value={0}
        maximum={1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </VStack>
  );
}
QuotaRow.Loading = QuotaRowLoading;

/** 횟수를 모르므로 이름과 빈 막대만 남긴다 */
function QuotaRowError({ label }: Pick<QuotaRowProps, 'label'>) {
  return (
    <VStack gap={6}>
      <Text size="b3" weight="semibold">
        {label}
      </Text>
      <Meter
        value={0}
        maximum={1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </VStack>
  );
}
QuotaRow.Error = QuotaRowError;
