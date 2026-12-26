import { useFeatureAccess } from '@src/features/billing/subscription/hooks/use-feature-access';
import { refreshWeeklyAchievements } from '@src/features/insights/achievement/queries/achievement-cache';
import { FirstReport } from '@src/features/insights/report/components/first-report';
import { ReportList, ThisWeekRecord } from '@src/features/insights/report/components/report-list';
import { ReportStatusBanner } from '@src/features/insights/report/components/report-status-banner';
import { useReportType } from '@src/features/insights/report/hooks/use-report-params';
import { refreshReports } from '@src/features/insights/report/queries/report-cache';
import { reportListTypeSchema } from '@src/features/insights/report/schemas/report-params.schema';
import { getReportTypeLabelKey } from '@src/features/insights/report/utils/report-label.view-model';
import { refreshDailyCompletions } from '@src/features/planning/todo/queries/todo-cache';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  H4,
  Mascot,
  QueryErrorBoundary,
  ReadableContent,
  SafeAreaScrollView,
  PillTabList,
  PillTabTrigger,
  Spacing,
  Text,
  TintedRefreshControl,
  ViewTabs,
  VStack,
} from '@src/shared/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

export default function ReportsScreen() {
  const { t } = useTranslation('ai');
  const queryClient = useQueryClient();
  const featureAccess = useFeatureAccess('AI_REPORT');
  const [reportType] = useReportType();
  const [isRefreshing, handleRefresh] = useRefresh(() =>
    Promise.all([
      refreshReports(queryClient),
      refreshWeeklyAchievements(queryClient),
      refreshDailyCompletions(queryClient),
    ]),
  );

  return (
    <>
      <Stack.Screen options={{ title: t('titles.reports') }} />

      <SafeAreaScrollView
        className="flex-1 bg-background"
        refreshControl={
          <TintedRefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
      >
        <ReadableContent className="px-4">
          <Spacing size={16} />

          {match(featureAccess.status)
            .with('premium', () => (
              <>
                <ReportTypeTabs />

                <Spacing size={4} />

                {/* 목록이 실패하면 상태 줄까지 오류 하나로 바꾸고, 상태 줄·추세만 실패하면 그 자리만 바꿔 목록은 남긴다 */}
                <QueryErrorBoundary fallback={ReportList.Error} resetKeys={[reportType]}>
                  <Box className="px-4">
                    <QueryErrorBoundary resetScope="parent" fallback={ReportStatusBanner.Error}>
                      <Suspense fallback={<ReportStatusBanner.Loading />}>
                        <ReportStatusBanner />
                      </Suspense>
                    </QueryErrorBoundary>
                  </Box>

                  <Spacing size={12} />

                  <Suspense fallback={<ReportList.Loading />}>
                    <ReportList />
                  </Suspense>
                </QueryErrorBoundary>
              </>
            ))
            .with('free', () => (
              <>
                <Intro
                  title={t('report.list.freeTitle')}
                  description={t('report.list.freeDescription')}
                />

                <Spacing size={16} />

                {/* 첫 리포트를 이미 썼으면 카드가 없고 간격도 남지 않는다 */}
                <VStack gap={16}>
                  <QueryErrorBoundary fallback={FirstReport.Error}>
                    <Suspense fallback={<FirstReport.Loading />}>
                      <FirstReport />
                    </Suspense>
                  </QueryErrorBoundary>

                  <ReportTypeTabs />
                </VStack>

                <Spacing size={12} />

                <QueryErrorBoundary fallback={ThisWeekRecord.Error}>
                  <Suspense fallback={<ThisWeekRecord.Loading />}>
                    <ThisWeekRecord access="free" />
                  </Suspense>
                </QueryErrorBoundary>

                <Spacing size={20} />

                <ReportList.Free />
              </>
            ))
            // 프리미엄 사용자가 매번 보는 화면이라 권한을 기다리는 동안에도 같은 자리를 잡는다
            .with('loading', () => (
              <>
                <ReportTypeTabs />

                <Spacing size={4} />

                <Box className="px-4">
                  <ReportStatusBanner.Loading />
                </Box>

                <Spacing size={12} />

                <ReportList.Loading />
              </>
            ))
            .with('error', () => (
              <>
                <ReportTypeTabs />

                <Spacing size={12} />

                <ReportList.Error
                  error={featureAccess.error}
                  reset={() => featureAccess.refetch()}
                />
              </>
            ))
            .exhaustive()}

          <Spacing size={32} />
        </ReadableContent>
      </SafeAreaScrollView>
    </>
  );
}

interface IntroProps {
  title: string;
  description: string;
}

/** 무료 회원에게 리포트가 무엇인지 알린다. 프리미엄은 매번 보는 화면이라 리포트부터 보인다 */
function Intro({ title, description }: IntroProps) {
  return (
    <Box className="items-center px-5">
      <Mascot pose="seated" className="h-20" />

      <Spacing size={8} />

      <H4 align="center" textBreakStrategy="highQuality">
        {title}
      </H4>
      <Text size="b4" color="muted" align="center">
        {description}
      </Text>
    </Box>
  );
}

function ReportTypeTabs() {
  const { t } = useTranslation('ai');
  const [reportType, setReportType] = useReportType();

  return (
    <ViewTabs schema={reportListTypeSchema} value={reportType} onValueChange={setReportType}>
      {/* 바깥 여백을 지나 화면 끝까지 밀리면서 알약은 카드와 왼쪽을 맞춘다 */}
      <PillTabList className="-mx-4">
        <PillTabTrigger value="WEEKLY">{t(getReportTypeLabelKey('WEEKLY'))}</PillTabTrigger>
        <PillTabTrigger value="MONTHLY">{t(getReportTypeLabelKey('MONTHLY'))}</PillTabTrigger>
      </PillTabList>
    </ViewTabs>
  );
}
