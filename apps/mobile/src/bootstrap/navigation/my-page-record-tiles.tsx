import { completionRate, weeklyAchievementBadge } from '@aido/api/vocabulary';
import { MyPageMenuTile } from '@src/features/identity/user/components/my-page-menu-tile';
import { BadgeIcon } from '@src/features/insights/achievement/components/badge-icon';
import {
  getWeeklyRecordDays,
  getWeeklyRecordTotals,
  type WeeklyRecordDay,
} from '@src/features/insights/report/utils/weekly-record.view-model';
import { useGetDailyCompletionsInRangeQueriesOptions } from '@src/features/planning/todo/queries/todo.queries';
import { getIsoWeekDateRange } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { Box, HStack, QueryErrorBoundary, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatCount, formatPercent } from '@src/shared/utils/number-format';
import { useSuspenseQueries } from '@tanstack/react-query';
import { maxBy } from 'es-toolkit';
import { type ReactNode, Suspense } from 'react';

/** 배지와 리포트로 가는 두 칸. 할 일 화면이 받아 둔 이번 주 기록을 미리 보인다. 폭이 모자라거나 글자가 가장 크면 위아래로 쌓인다 */
export function MyPageRecordTiles() {
  const { t } = useTranslation('user');
  const { fontScale } = useFontScale();
  const tileClassName = cn('grow basis-36', fontScale === 'xlarge' && 'min-w-full');

  return (
    <HStack gap={10} className="flex-wrap">
      <MyPageMenuTile
        label={t('mypage.items.achievements')}
        pathname="/achievements"
        className={tileClassName}
      >
        <QueryErrorBoundary fallback={WeekPreview.Error}>
          <Suspense fallback={<WeekPreview.Loading />}>
            <WeekBadge />
          </Suspense>
        </QueryErrorBoundary>
      </MyPageMenuTile>

      <MyPageMenuTile
        label={t('mypage.items.aiReports')}
        pathname="/reports"
        className={tileClassName}
      >
        <QueryErrorBoundary fallback={WeekPreview.Error}>
          <Suspense fallback={<WeekPreview.Loading />}>
            <WeekRate />
          </Suspense>
        </QueryErrorBoundary>
      </MyPageMenuTile>
    </HStack>
  );
}

function useSuspenseWeekDays(): WeeklyRecordDay[] {
  const todayKey = useTodayKey();
  const completionsByDate = useSuspenseQueries(
    useGetDailyCompletionsInRangeQueriesOptions(getIsoWeekDateRange(todayKey)),
  );

  return getWeeklyRecordDays(completionsByDate ?? {}, todayKey);
}

function WeekBadge() {
  const { t } = useTranslation('user');
  const { locale } = useDateFormatContext();
  const { completed, total } = getWeeklyRecordTotals(useSuspenseWeekDays());

  return (
    <WeekPreview
      picture={<BadgeIcon type={weeklyAchievementBadge(completed, total)} />}
      value={
        total === 0
          ? t('mypage.week.empty')
          : `${formatCount(completed, locale)}/${formatCount(total, locale)}`
      }
    />
  );
}

/** 하루에 막대 하나. 높이는 그날 할 일 수, 채운 만큼이 끝낸 수다 */
function WeekRate() {
  const { locale } = useDateFormatContext();
  const days = useSuspenseWeekDays();
  const { completed, total } = getWeeklyRecordTotals(days);
  const maxDayTotal = maxBy(days, (day) => day.total)?.total ?? 0;

  return (
    <WeekPreview
      picture={
        <HStack align="end" gap={4} className="h-full w-28 max-w-full">
          {days.map((day) => (
            <Box
              key={day.date}
              className="min-h-1.5 flex-1 justify-end overflow-hidden rounded-full bg-track"
              style={{ height: `${completionRate(day.total, maxDayTotal)}%` }}
            >
              <Box
                className="bg-accent"
                style={{ height: `${completionRate(day.completed, day.total)}%` }}
              />
            </Box>
          ))}
        </HStack>
      }
      value={formatPercent(completionRate(completed, total), locale)}
    />
  );
}

interface WeekPreviewProps {
  picture?: ReactNode;
  /** 아직 없으면 글자 자리만 잡는다 */
  value?: string;
}

/** 받는 중에도, 못 받아도 같은 높이다. 이번 주 기록을 못 받아도 칸은 눌려 그 화면으로 간다 */
function WeekPreview({ picture, value }: WeekPreviewProps) {
  const { t } = useTranslation('user');

  return (
    <VStack gap={8}>
      {/* 그림이 뜻하는 값은 아래 글이 말한다 */}
      <Box
        className="h-10 justify-end"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {picture}
      </Box>
      <VStack>
        <Text size="b4" weight="semibold" color="muted">
          {t('mypage.week.label')}
        </Text>
        {value == null ? (
          <TextSkeleton size="b2" className="w-14" />
        ) : (
          <Text size="b2" weight="bold" className="tabular-nums">
            {value}
          </Text>
        )}
      </VStack>
    </VStack>
  );
}

function WeekPreviewLoading() {
  return <WeekPreview />;
}
WeekPreview.Loading = WeekPreviewLoading;

function WeekPreviewError() {
  return <WeekPreview value="-" />;
}
WeekPreview.Error = WeekPreviewError;
