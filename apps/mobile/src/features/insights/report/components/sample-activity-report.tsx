import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Button, QueryErrorFallback, type QueryErrorFallbackProps } from '@src/shared/ui';

import { sampleReportParamsSchema } from '../schemas/report-params.schema';
import { createSampleReport } from '../utils/sample-report.view-model';
import { ActivityReport } from './activity-report';

/** 예시 값을 실제 리포트와 같은 카드에 그린다. 예시라 차트를 눌러도 지표를 남기지 않는다 */
export function SampleActivityReport() {
  const { language } = useLocaleContext();
  const [{ type, periodsAgo }] = useRouteParams(sampleReportParamsSchema);

  const todayKey = useTodayKey();

  return (
    <ActivityReport.Cards report={createSampleReport(type, periodsAgo, { todayKey, language })} />
  );
}

function SampleActivityReportSubscribeButton() {
  const { t } = useTranslation('ai');
  const handlePress = useInlinePremiumGate('AI_REPORT', { surface: 'report_sample' });

  return (
    <Button size="md" testID="report-sample-subscribe" onPress={handlePress}>
      {t('report.list.subscribeCta')}
    </Button>
  );
}
SampleActivityReport.SubscribeButton = SampleActivityReportSubscribeButton;

function SampleActivityReportError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
SampleActivityReport.Error = SampleActivityReportError;
