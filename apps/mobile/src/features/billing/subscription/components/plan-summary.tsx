import type { PlanQuotaFeatureKey } from '@aido/api/vocabulary';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  AiFilledIcon,
  HStack,
  Meter,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Surface } from 'heroui-native';

import { EntitlementPolicy } from '../domains/entitlement.model';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import { useQuotaStatus } from '../hooks/use-quota-status';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { RemainingQuota } from './remaining-quota';

/** 마이 탭의 무료 요금제 안내. 프리미엄은 구독 줄이 요금제를 말해 카드를 두지 않는다 */
export function PlanSummary() {
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  return EntitlementPolicy.hasFullAccess(entitlements) ? null : <RemainingQuota />;
}

/** 구독 화면이 보이는 이번 달 쓴 만큼. 프리미엄의 넉넉한 한도도 숫자로 보이고, 서버가 세지 않는 기능은 줄을 그리지 않는다 */
function PlanSummaryQuota() {
  const { t } = useTranslation('subscription');
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const now = useMinuteNow();
  const aiParse = EntitlementPolicy.findUsage(entitlements, 'AI_PARSE', now);
  const voiceNote = EntitlementPolicy.findUsage(entitlements, 'VOICE_NOTE', now);

  if (aiParse == null && voiceNote == null) {
    return null;
  }

  return (
    <Surface className="gap-4" testID="quota-summary">
      <QuotaHeader />
      <QuotaRow feature="AI_PARSE" label={t('quota.aiParse')} hint={t('quota.aiParseHint')} />
      <QuotaRow feature="VOICE_NOTE" label={t('quota.voiceNote')} />
    </Surface>
  );
}

function PlanSummaryQuotaLoading() {
  const { t } = useTranslation('subscription');

  return (
    <Surface className="gap-4" accessibilityState={{ busy: true }}>
      <QuotaHeader />
      <QuotaRow.Loading label={t('quota.aiParse')} hint={t('quota.aiParseHint')} />
      <QuotaRow.Loading label={t('quota.voiceNote')} />
    </Surface>
  );
}
PlanSummaryQuota.Loading = PlanSummaryQuotaLoading;
PlanSummary.Quota = PlanSummaryQuota;

/** 영속 권한 캐시로 프리미엄을 알면 자리를 비우고, 모르면 대부분인 무료 모양으로 자리를 잡는다 */
function PlanSummaryLoading() {
  const { data: entitlements } = useQuery(useGetEntitlementsQueryOptions());

  if (entitlements != null && EntitlementPolicy.hasFullAccess(entitlements)) {
    return null;
  }
  return <RemainingQuota.Loading />;
}
PlanSummary.Loading = PlanSummaryLoading;

PlanSummary.Error = RemainingQuota.Error;

function QuotaHeader() {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={6} align="center">
      <AiFilledIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-accent"
      />
      <Text size="b4" weight="semibold" color="muted" className="flex-1">
        {t('quota.summaryTitle')}
      </Text>
    </HStack>
  );
}

interface QuotaRowProps {
  feature: PlanQuotaFeatureKey;
  label: string;
  hint?: string;
}

/** 막대는 쓴 만큼 찬다. 다 쓴 항목만 주황으로 칠하고 다시 생기는 날을 붙인다 */
function QuotaRow({ feature, label, hint }: QuotaRowProps) {
  const { t } = useTranslation('subscription');
  const { locale } = useDateFormatContext();
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { type } = useQuotaStatus(feature);
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();
  const usage = EntitlementPolicy.findUsage(entitlements, feature, now);

  if (usage == null) {
    return null;
  }

  const isUsedUp = type === 'used-up';
  const refill = isUsedUp ? formatRefillSentence(entitlements, feature, now) : null;

  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" className="flex-1">
          {label}
        </Text>
        <Text
          size="b4"
          weight="semibold"
          color={isUsedUp ? 'accent' : 'muted'}
          className="tabular-nums"
        >
          {t('upsell.usage', {
            used: formatCount(usage.used, locale),
            limit: formatCount(usage.limit, locale),
          })}
        </Text>
      </HStack>
      <Meter
        value={usage.used}
        maximum={usage.limit}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {refill != null && (
        <Text size="e1" weight="semibold" color="muted">
          {refill}
        </Text>
      )}
      {hint != null && (
        <WordWrapText size="e1" color="muted">
          {hint}
        </WordWrapText>
      )}
    </VStack>
  );
}

function QuotaRowLoading({ label, hint }: Pick<QuotaRowProps, 'label' | 'hint'>) {
  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" className="flex-1">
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
      {hint != null && (
        <WordWrapText size="e1" color="muted">
          {hint}
        </WordWrapText>
      )}
    </VStack>
  );
}
QuotaRow.Loading = QuotaRowLoading;
