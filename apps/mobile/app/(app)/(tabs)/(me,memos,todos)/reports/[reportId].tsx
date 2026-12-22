import { SuggestionsPreview } from '@src/features/assistant/suggestion/components/suggestions-preview';
import { PremiumRequired } from '@src/features/billing/subscription/components/premium-required';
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
} from '@src/shared/ui';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

export default function ReportDetailRoute() {
  const route = useRouteParamsOrRedirect(reportParamsSchema, { fallbackHref: '/reports' });

  if (route.redirect != null) {
    return route.redirect;
  }

  return <ReportDetailScreen />;
}

function ReportDetailScreen() {
  const [reportId] = useReportId();
  const featureAccess = useFeatureAccess('AI_REPORT');

  return (
    <SafeAreaScrollView className="flex-1 bg-white" contentContainerClassName="grow">
      <ReadableContent className="grow px-4 pb-8">
        <Spacing size={16} />

        {match(featureAccess.status)
          .with('free', () => <PremiumRequired feature="AI_REPORT" surface="report_detail" />)
          // 권한을 모르면 서버가 판단하게 그대로 묻는다
          .with('premium', 'loading', 'error', () => (
            <>
              <QueryErrorBoundary resetKeys={[reportId]} fallback={ActivityReport.Error}>
                <Suspense fallback={<ActivityReport.Loading />}>
                  <ActivityReport />
                </Suspense>
              </QueryErrorBoundary>

              <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
                <Suspense fallback={<SuggestionsPreview.Loading className="mt-3" />}>
                  <SuggestionsPreview className="mt-3" />
                </Suspense>
              </QueryErrorBoundary>
            </>
          ))
          .exhaustive()}
      </ReadableContent>
    </SafeAreaScrollView>
  );
}
