import { PremiumRequired } from '@src/features/billing/subscription/components/premium-required';
import { useFeatureAccess } from '@src/features/billing/subscription/hooks/use-feature-access';
import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { AiConsentAction } from '@src/features/identity/consent/components/ai-consent-action';
import {
  useGetPreferenceQueryOptions,
  useGetTimeFormatQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { getCategoryIcon } from '@src/features/planning/category/domains/todo-category.model';
import { useTrack, useTrackView } from '@src/shared/analytics';
import type { ReportChart } from '@src/shared/analytics/schemas/analytics-event.schema';
import { HOURS_PER_DAY } from '@src/shared/constants/time-units';
import { formatHourLabel } from '@src/shared/date/format/date-format';
import { formatDateKeyRange } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  AiIcon,
  Button,
  HStack,
  Meter,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  SearchIllustration,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { formatPercent, formatTodoCount } from '@src/shared/utils/number-format';
import { usePrefetchQuery, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { Skeleton, Surface, Chip } from 'heroui-native';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { match } from 'ts-pattern';

import { isReportPremiumRequiredError, isReportUnavailableError } from '../domains/report.error';
import {
  type AiReport,
  type DailyCompletion,
  ReportPolicy,
  type ReportType,
} from '../domains/report.model';
import { useReportId } from '../hooks/use-report-params';
import { useGetReportDetailQueryOptions } from '../queries/report.queries';
import { formatDailyValueLine, getDailyCompletionLabels } from '../utils/report-chart.view-model';
import { getReportTypeLabelKey } from '../utils/report-label.view-model';
import { formatReportPeriodLabel } from '../utils/report-period.view-model';
import { CompletionHourChart } from './completion-hour-chart';
import { CompletionRateHeadline } from './completion-rate-headline';
import { DailyCompletionChart } from './daily-completion-chart';
import { DailyValueLine } from './daily-value-line';
import { ReportStat } from './report-stat';

const LOADING_STAT_COUNT = 3;

export function ActivityReport() {
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const [reportId] = useReportId();

  // 시간대 카드가 읽는 시간 표기를 리포트를 받은 뒤에야 조회하지 않게 함께 건다
  usePrefetchQuery(useGetPreferenceQueryOptions());
  const { data: report } = useSuspenseQuery(useGetReportDetailQueryOptions({ reportId }));
  const accountId = useMyAccountId();

  useTrackView({
    key: String(reportId),
    event: ['ai_report_viewed', { report_id: reportId, report_type: report.type }],
  });

  const handleFirstChartTap = (chart: ReportChart) => {
    trackEvent('ai_report_chart_tapped', { chart });
    if (accountId != null) {
      trackAttributedFeatureSuccess({ accountId, feature: 'ai_report' });
    }
  };

  return <ActivityReport.Cards report={report} onFirstChartTap={handleFirstChartTap} />;
}

interface ActivityReportCardsProps {
  report: AiReport;
  /** 차트마다 처음 누를 때 한 번 부른다. 예시 리포트는 넘기지 않아 지표를 남기지 않는다 */
  onFirstChartTap?: (chart: ReportChart) => void;
}

function ActivityReportCards({ report, onFirstChartTap }: ActivityReportCardsProps) {
  const { t } = useTranslation('ai');

  const { peakHour, stats } = report;
  const [nextTip, ...otherTips] = report.aiTips;

  return (
    <VStack gap={12}>
      {nextTip != null && <ActivityReport.NextTip reportType={report.type} tip={nextTip} />}

      <Surface className="gap-4" testID="report-summary">
        <ReportPeriodLabel report={report} />
        <CompletionRateHeadline report={report} />
        <HStack gap={20} wrap="wrap">
          <ReportStat
            label={t('report.card.completed')}
            value={`${formatTodoCount(stats.completedTodos)}/${formatTodoCount(stats.totalTodos)}`}
          />
          {stats.perfectDays != null && (
            <ReportStat
              label={t('report.card.perfectDays')}
              value={t('report.card.days', { count: stats.perfectDays })}
            />
          )}
          <ReportStat
            label={t('report.card.streak')}
            value={t('report.card.days', { count: stats.streakDays })}
          />
        </HStack>
      </Surface>

      {report.dailyCompletions != null && (
        <ActivityReport.DailyCompletions
          reportType={report.type}
          dailyCompletions={report.dailyCompletions}
          onFirstTap={() => onFirstChartTap?.('daily_completions')}
        />
      )}
      {peakHour != null && (
        <ActivityReport.CompletionHours
          hourlyCounts={ReportPolicy.getHourlyCompletionCounts(report)}
          peakHour={peakHour}
          onFirstTap={() => onFirstChartTap?.('completion_hours')}
        />
      )}
      {report.categoryBreakdown.length > 0 && (
        <CategoryBreakdown items={report.categoryBreakdown} />
      )}
      {(report.aiSummary.length > 0 || otherTips.length > 0) && (
        <ActivityReport.Coach
          contentSource={report.aiContentSource}
          summary={report.aiSummary}
          tips={otherTips}
        />
      )}
    </VStack>
  );
}
ActivityReport.Cards = ActivityReportCards;

/** 읽고 나서 할 일 하나. 리포트를 열면 가장 먼저 보인다 */
function ActivityReportNextTip({ reportType, tip }: { reportType: ReportType; tip: string }) {
  const { t } = useTranslation('ai');

  return (
    <Surface className="gap-1" testID="report-next-tip">
      <Text size="b4" weight="semibold" color="accent" accessibilityRole="header">
        {match(reportType)
          .with('WEEKLY', () => t('report.detail.nextWeekTip'))
          .with('MONTHLY', () => t('report.detail.nextMonthTip'))
          .exhaustive()}
      </Text>
      <WordWrapText size="b1" weight="bold">
        {tip}
      </WordWrapText>
    </Surface>
  );
}
ActivityReport.NextTip = ActivityReportNextTip;

interface DailyCompletionsProps {
  reportType: ReportType;
  dailyCompletions: DailyCompletion[];
  onFirstTap?: () => void;
}

function ActivityReportDailyCompletions({
  reportType,
  dailyCompletions,
  onFirstTap,
}: DailyCompletionsProps) {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const valueLine = formatDailyValueLine(dailyCompletions, selectedIndex, dateFormatContext);

  const handleSelectedIndexChange = (index: number) => {
    if (selectedIndex == null) {
      onFirstTap?.();
    }
    setSelectedIndex(index);
  };

  return (
    <Surface className="gap-4">
      <Text size="b3" weight="semibold" accessibilityRole="header">
        {t('report.detail.dailyCompletions')}
      </Text>
      <VStack gap={8}>
        <DailyCompletionChart
          values={dailyCompletions}
          labels={getDailyCompletionLabels(reportType, dailyCompletions, dateFormatContext)}
          selectedIndex={selectedIndex}
          onSelectedIndexChange={handleSelectedIndexChange}
          accessibilityLabel={t('report.detail.dailyCompletions')}
          accessibilityValue={{ text: valueLine ?? undefined }}
          testID="report-daily-chart"
        />
        <DailyValueLine>{valueLine}</DailyValueLine>
      </VStack>
    </Surface>
  );
}
ActivityReport.DailyCompletions = ActivityReportDailyCompletions;

interface CompletionHoursProps {
  /** 0시부터 23시까지 시마다 끝낸 수 */
  hourlyCounts: number[];
  peakHour: number;
  onFirstTap?: () => void;
}

function ActivityReportCompletionHours({
  hourlyCounts,
  peakHour,
  onFirstTap,
}: CompletionHoursProps) {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();
  const { data: timeFormat } = useSuspenseQuery(useGetTimeFormatQueryOptions());

  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const hourLabels = range(HOURS_PER_DAY).map((hour) =>
    formatHourLabel(hour, timeFormat, dateFormatContext),
  );
  const valueLine =
    selectedHour == null
      ? t('report.detail.peakHour', {
          hour: formatHourLabel(peakHour, timeFormat, dateFormatContext),
        })
      : t('report.detail.hourCompletions', {
          hour: formatHourLabel(selectedHour, timeFormat, dateFormatContext),
          count: hourlyCounts[selectedHour] ?? 0,
        });

  const handleSelectedHourChange = (hour: number) => {
    if (selectedHour == null) {
      onFirstTap?.();
    }
    setSelectedHour(hour);
  };

  return (
    <Surface className="gap-4">
      <Text size="b3" weight="semibold" accessibilityRole="header">
        {t('report.detail.completionHours')}
      </Text>
      <VStack gap={8}>
        <CompletionHourChart
          values={hourlyCounts}
          labels={hourLabels}
          selectedIndex={selectedHour}
          onSelectedIndexChange={handleSelectedHourChange}
          accessibilityLabel={t('report.detail.completionHours')}
          accessibilityValue={{ text: valueLine }}
          testID="report-hour-chart"
        />
        <Text size="b4" color="muted" className="tabular-nums">
          {valueLine}
        </Text>
      </VStack>
    </Surface>
  );
}
ActivityReport.CompletionHours = ActivityReportCompletionHours;

interface ActivityReportCoachProps {
  contentSource: AiReport['aiContentSource'];
  summary: string;
  tips: string[];
}

function ActivityReportCoach({ contentSource, summary, tips }: ActivityReportCoachProps) {
  const { t } = useTranslation('ai');
  const fontScaledSize = useFontScaledSize();

  return (
    <Surface className="gap-3">
      {/* AI 없이 통계로 채운 글은 AI가 쓴 것처럼 보이지 않게 이름을 바꾼다 */}
      {match(contentSource)
        .with('TEMPLATE', () => (
          <Text size="b3" weight="semibold" accessibilityRole="header">
            {t('report.coach.templateTitle')}
          </Text>
        ))
        .with('AI', () => (
          <HStack align="center" gap={6}>
            <AiIcon
              width={fontScaledSize(16)}
              height={fontScaledSize(16)}
              colorClassName="text-foreground"
            />
            <Text size="b3" weight="semibold" accessibilityRole="header">
              {t('report.coach.aiTitle')}
            </Text>
          </HStack>
        ))
        .exhaustive()}
      {/* 긴 한글 글이 Android에서 단어 중간에 끊기지 않게 단어 단위로 줄을 바꾼다 */}
      {summary.length > 0 && (
        <WordWrapText size="b4" color="muted">
          {summary}
        </WordWrapText>
      )}
      {tips.map((tip, index) => (
        <HStack key={`${index}-${tip}`} gap={8} className="items-start">
          <Text size="b4" weight="bold" color="accent">
            {index + 1}.
          </Text>
          <WordWrapText size="b4" color="muted" className="flex-1">
            {tip}
          </WordWrapText>
        </HStack>
      ))}
      {contentSource === 'TEMPLATE' && (
        <AiConsentAction>{t('report.coach.turnOn')}</AiConsentAction>
      )}
    </Surface>
  );
}
ActivityReport.Coach = ActivityReportCoach;

/** 첫 리포트를 다 읽은 무료 회원에게만 다음 리포트를 받는 길을 준다. 방금 구독해 서버가 확인하는 동안에도 다시 권하지 않는다 */
function ActivityReportSubscribeOffer() {
  const { status } = useFeatureAccess('AI_REPORT');
  const isConfirmingPremium = useIsConfirmingPremium();

  if (status !== 'free' || isConfirmingPremium) {
    return null;
  }
  return <SubscribeOffer />;
}
ActivityReport.SubscribeOffer = ActivityReportSubscribeOffer;

function SubscribeOffer() {
  const { t } = useTranslation('ai');
  const handlePress = useInlinePremiumGate('AI_REPORT', { surface: 'report_detail' });

  return (
    <VStack gap={12}>
      <Text size="b2" weight="semibold" align="center">
        {t('report.detail.subscribeTitle')}
      </Text>
      <Button size="md" testID="report-detail-subscribe" onPress={handlePress}>
        {t('report.list.subscribeCta')}
      </Button>
    </VStack>
  );
}

function ActivityReportLoading() {
  return (
    <VStack gap={12}>
      <Surface className="gap-1">
        <TextSkeleton size="b4" className="w-28" />
        <TextSkeleton size="b1" className="w-64" />
      </Surface>
      <Surface className="gap-4">
        <HStack align="center" gap={8}>
          <Skeleton className="h-6 w-12 rounded-full" />
          <TextSkeleton size="b2" className="w-24" />
          <TextSkeleton size="b4" className="w-32" />
        </HStack>
        <CompletionRateHeadline.Loading />
        <HStack gap={20}>
          {range(LOADING_STAT_COUNT).map((index) => (
            <ReportStat.Loading key={index} />
          ))}
        </HStack>
      </Surface>
      <Surface className="gap-4">
        <TextSkeleton size="b3" className="w-32" />
        <VStack gap={8}>
          <DailyCompletionChart.Loading />
          <TextSkeleton size="b4" className="w-48" />
        </VStack>
      </Surface>
      <Surface className="gap-4">
        <TextSkeleton size="b3" className="w-28" />
        <VStack gap={8}>
          <CompletionHourChart.Loading />
          <TextSkeleton size="b4" className="w-48" />
        </VStack>
      </Surface>
    </VStack>
  );
}
ActivityReport.Loading = ActivityReportLoading;

/** 구독이 끝났으면 프리미엄을 안내하고, 지워졌거나 볼 수 없는 리포트는 목록으로 보내고, 그 밖의 실패는 다시 시도를 준다. 예전 알림·딥링크가 지운 리포트를 열 때 보인다 */
function ActivityReportError({ error, reset }: QueryErrorFallbackProps) {
  const router = useRouter();
  const { t } = useTranslation('ai');

  if (isReportPremiumRequiredError(error)) {
    return <PremiumRequired feature="AI_REPORT" surface="report_detail" />;
  }
  if (!isReportUnavailableError(error)) {
    return <QueryErrorFallback title={t('report.loadFailed.report')} reset={reset} />;
  }

  return (
    <Result
      icon={<SearchIllustration />}
      testID="report-unavailable"
      title={t('report.unavailable.title')}
      description={t('report.unavailable.description')}
      button={
        <Result.Button onPress={() => router.dismissTo('/reports')}>
          {t('report.unavailable.backToList')}
        </Result.Button>
      }
    />
  );
}
ActivityReport.Error = ActivityReportError;

function ReportPeriodLabel({ report }: { report: AiReport }) {
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  return (
    <HStack align="center" gap={8} className="flex-wrap">
      <ActivityReport.TypeChip type={report.type} className="self-center" />

      <Text size="b2" weight="semibold">
        {formatReportPeriodLabel(report, todayKey, dateFormatContext)}
      </Text>

      <Text size="b4" color="muted">
        {formatDateKeyRange(
          report.dateRange.startDate,
          report.dateRange.endDate,
          todayKey,
          dateFormatContext,
        )}
      </Text>
    </HStack>
  );
}

function CategoryBreakdown({ items }: { items: AiReport['categoryBreakdown'] }) {
  const { t } = useTranslation('ai');
  const { locale } = useDateFormatContext();

  return (
    <Surface className="gap-4">
      <Text size="b3" weight="semibold" accessibilityRole="header">
        {t('report.detail.categoryBreakdown')}
      </Text>
      {items.map((item) => (
        <VStack key={item.name} gap={4}>
          <HStack justify="between" align="center" gap={12}>
            {/* 이름만 줄여 개수·달성률은 늘 다 보인다 */}
            <HStack align="center" gap={6} className="shrink">
              <CategoryIcon
                icon={getCategoryIcon(item.name, item.icon)}
                color={item.color}
                size="sm"
              />
              <Text size="b4" numberOfLines={1} className="shrink">
                {item.name}
              </Text>
            </HStack>
            <Text size="b4" color="muted" className="shrink-0 tabular-nums">
              {formatTodoCount(item.completed)}/{formatTodoCount(item.total)} (
              {formatPercent(item.rate, locale)})
            </Text>
          </HStack>
          <Meter
            value={item.completed}
            maximum={item.total}
            color={item.color}
            size="md"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </VStack>
      ))}
    </Surface>
  );
}

interface ActivityReportTypeChipProps extends Omit<
  ComponentProps<typeof Chip>,
  'children' | 'color' | 'variant'
> {
  type: ReportType;
}

function ActivityReportTypeChip({ type, ...props }: ActivityReportTypeChipProps) {
  const { t } = useTranslation('ai');

  return (
    <Chip
      size="sm"
      variant="soft"
      color={type === 'WEEKLY' ? 'accent' : 'default'}
      pointerEvents="none"
      {...props}
    >
      <Chip.Label>{t(getReportTypeLabelKey(type))}</Chip.Label>
    </Chip>
  );
}
ActivityReport.TypeChip = ActivityReportTypeChip;
