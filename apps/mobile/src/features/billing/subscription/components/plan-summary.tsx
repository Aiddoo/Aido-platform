import type { PlanQuotaFeatureKey } from '@aido/api/vocabulary';
import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  AiIcon,
  Button,
  HStack,
  Meter,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Surface } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { EntitlementPolicy, type EntitlementSnapshot } from '../domains/entitlement.model';
import { useFormatQuotaStatus } from '../hooks/use-format-quota-status';
import { useFormatRefillSentence } from '../hooks/use-format-refill-sentence';
import {
  selectHasFullAccess,
  useGetEntitlementsQueryOptions,
} from '../queries/entitlement.queries';

interface QuotaMeterValue {
  label: string;
  value: number;
  limit: number;
  isUsedUp: boolean;
  refill: string | null;
}

function useQuotaValues(snapshot: EntitlementSnapshot, mode: 'remaining' | 'used') {
  const { t } = useTranslation('subscription');
  const { locale } = useDateFormatContext();
  const now = useMinuteNow();
  const formatQuotaStatus = useFormatQuotaStatus();
  const formatRefillSentence = useFormatRefillSentence();

  const readValue = (feature: PlanQuotaFeatureKey): QuotaMeterValue | null => {
    const status = EntitlementPolicy.getQuotaStatus(snapshot, feature, now);
    const isUsedUp = status.type === 'used-up';
    const refill = isUsedUp ? formatRefillSentence(snapshot, feature, now) : null;

    if (mode === 'remaining') {
      const label = formatQuotaStatus(status);
      const value = EntitlementPolicy.findRemainingCount(snapshot, feature);
      const limit = EntitlementPolicy.findLimit(snapshot, feature);
      if (label == null || value == null || limit == null) {
        return null;
      }
      return { label, value, limit, isUsedUp, refill };
    }

    const usage = EntitlementPolicy.findUsage(snapshot, feature, now);
    if (usage == null) {
      return null;
    }
    return {
      label: t('upsell.usage', {
        used: formatCount(usage.used, locale),
        limit: formatCount(usage.limit, locale),
      }),
      value: usage.used,
      limit: usage.limit,
      isUsedUp,
      refill,
    };
  };
  return { aiParse: readValue('AI_PARSE'), voiceNote: readValue('VOICE_NOTE') };
}

export function PlanSummary() {
  const { data: snapshot } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  return EntitlementPolicy.hasFullAccess(snapshot) ? null : <RemainingQuota snapshot={snapshot} />;
}

function RemainingQuota({ snapshot }: { snapshot: EntitlementSnapshot }) {
  const { t } = useTranslation('subscription');
  const { aiParse, voiceNote } = useQuotaValues(snapshot, 'remaining');
  if (aiParse == null && voiceNote == null) {
    return null;
  }
  const isAnyUsedUp = aiParse?.isUsedUp || voiceNote?.isUsedUp;

  return (
    <Surface className="gap-4 p-4" testID="quota-summary">
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.remainingTitle')}
      </Text>
      <QuotaRow amount={aiParse} label={t('quota.aiParse')} isEmphasized />
      <QuotaRow amount={voiceNote} label={t('quota.voiceNote')} isEmphasized />
      <ViewPremiumButton variant={isAnyUsedUp ? 'primary' : 'secondary'} />
    </Surface>
  );
}

/** 권한을 읽기 전에는 무료 모양으로 자리를 잡고, 캐시에서 프리미엄을 확인하면 비워 둔다. */
function PlanSummaryLoading() {
  const { t } = useTranslation('subscription');
  const { data: hasFullAccess } = useQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectHasFullAccess,
  });
  if (hasFullAccess) {
    return null;
  }

  return (
    <Surface className="gap-4 p-4" accessibilityState={{ busy: true }}>
      <Text size="b4" weight="bold" color="muted" accessibilityRole="header">
        {t('quota.remainingTitle')}
      </Text>
      <QuotaRow.Loading isEmphasized label={t('quota.aiParse')} />
      <QuotaRow.Loading isEmphasized label={t('quota.voiceNote')} />
      <ViewPremiumButton variant="secondary" />
    </Surface>
  );
}
PlanSummary.Loading = PlanSummaryLoading;

/** 받은 뒤와 같은 줄과 버튼 자리를 써서 실패해도 아래 메뉴가 움직이지 않는다 */
function PlanSummaryError({ reset }: QueryErrorFallbackProps) {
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
PlanSummary.Error = PlanSummaryError;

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

/** 구독 화면이 보이는 이번 달 쓴 만큼. 프리미엄의 넉넉한 한도도 숫자로 보이고, 서버가 세지 않는 기능은 줄을 그리지 않는다 */
function PlanSummaryQuota() {
  const { t } = useTranslation('subscription');
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { aiParse, voiceNote } = useQuotaValues(entitlements, 'used');

  if (aiParse == null && voiceNote == null) {
    return null;
  }

  return (
    <Surface className="gap-4" testID="quota-summary">
      <QuotaHeader />
      <QuotaRow amount={aiParse} label={t('quota.aiParse')} hint={t('quota.aiParseHint')} />
      <QuotaRow amount={voiceNote} label={t('quota.voiceNote')} />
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

function QuotaHeader() {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={6} align="center">
      <AiIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-foreground"
      />
      <Text size="b4" weight="semibold" color="muted" className="flex-1">
        {t('quota.summaryTitle')}
      </Text>
    </HStack>
  );
}

interface QuotaRowProps {
  label: string;
  hint?: string;
  isEmphasized?: boolean;
}

function QuotaRow({ amount, ...props }: QuotaRowProps & { amount: QuotaMeterValue | null }) {
  if (amount == null) {
    return null;
  }
  return (
    <QuotaRow.Meter {...props} amount={amount}>
      <Text
        size="b4"
        weight="semibold"
        color={amount.isUsedUp ? 'accent' : 'muted'}
        className="tabular-nums"
      >
        {amount.label}
      </Text>
    </QuotaRow.Meter>
  );
}

function QuotaRowMeter({
  label,
  isEmphasized,
  amount,
  hint,
  children,
}: QuotaRowProps & { amount?: QuotaMeterValue; children?: ReactNode }) {
  return (
    <VStack gap={6}>
      <HStack gap={12} align="center">
        <Text size="b3" weight={isEmphasized ? 'semibold' : undefined} className="flex-1">
          {label}
        </Text>
        {children}
      </HStack>
      <Meter
        value={amount?.value ?? 0}
        maximum={amount?.limit ?? 1}
        size="md"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {amount?.refill != null && (
        <Text size="e1" weight="semibold" color="muted">
          {amount.refill}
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
QuotaRow.Meter = QuotaRowMeter;

function QuotaRowLoading(props: QuotaRowProps) {
  return (
    <QuotaRow.Meter {...props}>
      <TextSkeleton size="b4" className="w-12" />
    </QuotaRow.Meter>
  );
}
QuotaRow.Loading = QuotaRowLoading;

function QuotaRowError({ label }: Pick<QuotaRowProps, 'label'>) {
  return <QuotaRow.Meter label={label} isEmphasized />;
}
QuotaRow.Error = QuotaRowError;
