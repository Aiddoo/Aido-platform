import { SuggestionsPreview } from '@src/features/assistant/suggestion/components/suggestions-preview';
import { useFeatureAccess } from '@src/features/billing/subscription/hooks/use-feature-access';
import { ActivityReport } from '@src/features/insights/report/components/activity-report';
import { useReportId } from '@src/features/insights/report/hooks/use-report-params';
import { reportParamsSchema } from '@src/features/insights/report/schemas/report-params.schema';
import { useRouteParamsOrRedirect } from '@src/shared/hooks/use-route-params-or-redirect';
import {
  QueryErrorBoundary,
  QueryErrorFallback,
  ReadableContent,
  SafeAreaScrollView,
  Spacing,
  VStack,
} from '@src/shared/ui';
import { Suspense } from 'react';

export default function ReportDetailRoute() {
  const route = useRouteParamsOrRedirect(reportParamsSchema, { fallbackHref: '/reports' });

  if (route.redirect != null) {
    return route.redirect;
  }

  return <ReportDetailScreen />;
}

function ReportDetailScreen() {
  const [reportId] = useReportId();
  const suggestionAccess = useFeatureAccess('AI_SUGGESTION');

  return (
    <SafeAreaScrollView className="flex-1 bg-background" contentContainerClassName="grow">
      <ReadableContent className="grow px-4 pb-8">
        <Spacing size={16} />

        {/* 무료여도 첫 리포트는 열린다. 열 수 있는지는 서버가 정하고, 막히면 오류 화면이 프리미엄을 안내한다 */}
        <QueryErrorBoundary resetKeys={[reportId]} fallback={ActivityReport.Error}>
          <Suspense fallback={<ActivityReport.Loading />}>
            <VStack gap={24}>
              <ActivityReport />
              <ActivityReport.SubscribeOffer />
            </VStack>
          </Suspense>
        </QueryErrorBoundary>

        {/* 무료에는 서버가 제안을 주지 않는다. 물으면 불러오는 모양만 나왔다 사라진다 */}
        {suggestionAccess.status === 'premium' && (
          <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
            <Suspense fallback={<SuggestionsPreview.Loading className="mt-3" />}>
              <SuggestionsPreview className="mt-3" />
            </Suspense>
          </QueryErrorBoundary>
        )}
      </ReadableContent>
    </SafeAreaScrollView>
  );
}
