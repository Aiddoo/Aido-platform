import { useAiDataSharingConsentGate } from '@src/features/identity/consent/hooks/use-ai-data-sharing-consent-gate';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useIsMutating, useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigation, useRouter } from 'expo-router';
import { Skeleton, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import { getFirstReportFailure } from '../domains/report.error';
import { REPORT_MUTATION_KEYS } from '../queries/report-mutation-keys';
import { useCreateFirstReportMutationOptions } from '../queries/report.mutations';
import { useGetReportStatusQueryOptions } from '../queries/report.queries';

/** 무료 계정이 지난주 내 기록으로 한 번 만드는 리포트. 지난주 할 일이 없으면 언제 만들 수 있는지 알리고, 만들었으면 여는 길이 된다 */
export function FirstReport() {
  const navigation = useNavigation();
  const router = useRouter();
  const navigate = useNavigationTap(router.navigate);
  const aiConsent = useAiDataSharingConsentGate();

  const { data: status } = useSuspenseQuery(useGetReportStatusQueryOptions());
  const createFirstReport = useMutation(useCreateFirstReportMutationOptions());
  // 만드는 데 1분쯤 걸려 화면을 나갔다 와도 버튼이 이어서 돈다
  const isCreating = 0 < useIsMutating({ mutationKey: REPORT_MUTATION_KEYS.createFirstReport() });

  const openReport = (reportId: number) =>
    navigate({ pathname: '/reports/[reportId]', params: { reportId: String(reportId) } });

  const handleCreatePress = useSingleTap(async () => {
    const consent = await aiConsent.requestAgreementIfNeeded();
    if (!consent.hasAgreed) {
      return;
    }
    createFirstReport.mutate(undefined, {
      onSuccess: (report) => {
        // 기다리는 사이 다른 화면으로 갔으면 끌고 오지 않는다. 돌아오면 여는 버튼이 있다
        if (navigation.isFocused()) {
          openReport(report.id);
        }
      },
    });
  });

  return match(status.firstReport)
    .with({ state: 'available' }, () => (
      <FirstReport.Offer
        error={createFirstReport.error}
        isCreating={isCreating}
        onCreate={handleCreatePress}
      />
    ))
    .with({ state: 'noTodosLastWeek' }, () => <FirstReport.Upcoming />)
    .with({ state: 'created' }, ({ reportId }) => (
      <FirstReport.Ready onOpen={() => openReport(reportId)} />
    ))
    .with({ state: 'used' }, () => null)
    .exhaustive();
}

interface FirstReportOfferProps {
  /** 앞서 누른 것이 실패한 까닭 */
  error: unknown;
  isCreating: boolean;
  onCreate: () => void;
}

function FirstReportOffer({ error, isCreating, onCreate }: FirstReportOfferProps) {
  const { t } = useTranslation('ai');

  return (
    <Surface className="gap-4" testID="first-report-offer">
      <VStack gap={4}>
        <Text size="b4" weight="semibold" color="accent">
          {t('report.first.badge')}
        </Text>
        <Text size="b1" weight="bold" textBreakStrategy="highQuality">
          {t('report.first.title')}
        </Text>
        <Text size="b4" color="muted" textBreakStrategy="highQuality">
          {isCreating ? t('report.first.creating') : t('report.first.description')}
        </Text>
      </VStack>

      {error != null && !isCreating && <FirstReport.Failure error={error} />}

      <Button size="md" testID="first-report-create" isLoading={isCreating} onPress={onCreate}>
        {t('report.first.create')}
      </Button>
    </Surface>
  );
}
FirstReport.Offer = FirstReportOffer;

/** 못 만든 까닭과 무료 기회가 남는지. 예상하지 못한 실패는 토스트가 알린다 */
function FirstReportFailure({ error }: { error: unknown }) {
  const { t } = useTranslation('ai');
  const failure = getFirstReportFailure(error);

  if (failure === 'unknown') {
    return null;
  }

  return (
    <Text
      size="b4"
      color="danger"
      textBreakStrategy="highQuality"
      accessibilityLiveRegion="polite"
      testID="first-report-failure"
    >
      {match(failure)
        .with('noTodosLastWeek', () => t('report.first.failure.noTodosLastWeek'))
        .with('consentRequired', () => t('report.first.failure.consentRequired'))
        .with('aiFailed', () => t('report.first.failure.aiFailed'))
        .with('aiUnavailable', () => t('report.first.failure.aiUnavailable'))
        .with('unconfirmed', () => t('report.first.failure.unconfirmed'))
        .exhaustive()}
    </Text>
  );
}
FirstReport.Failure = FirstReportFailure;

/** 지난주 할 일이 없어 아직 만들 수 없다. 누를 것 없이 언제 만들 수 있는지만 알린다 */
function FirstReportUpcoming() {
  const { t } = useTranslation('ai');

  return (
    <Surface className="gap-1" testID="first-report-upcoming">
      <Text size="b4" weight="semibold" color="accent">
        {t('report.first.badge')}
      </Text>
      <Text size="b1" weight="bold" textBreakStrategy="highQuality">
        {t('report.first.upcomingTitle')}
      </Text>
      <Text size="b4" color="muted" textBreakStrategy="highQuality">
        {t('report.first.upcomingDescription')}
      </Text>
    </Surface>
  );
}
FirstReport.Upcoming = FirstReportUpcoming;

function FirstReportReady({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation('ai');

  return (
    <Surface className="gap-4" testID="first-report-ready">
      <Text size="b1" weight="bold" textBreakStrategy="highQuality">
        {t('report.first.readyTitle')}
      </Text>
      <Button size="md" testID="first-report-open" onPress={onOpen}>
        {t('report.first.open')}
      </Button>
    </Surface>
  );
}
FirstReport.Ready = FirstReportReady;

function FirstReportLoading() {
  return (
    <Surface className="gap-4" accessibilityState={{ busy: true }}>
      <VStack gap={4}>
        <TextSkeleton size="b4" className="w-28" />
        <TextSkeleton size="b1" className="w-56" />
        <TextSkeleton size="b4" className="w-48" />
      </VStack>
      <Skeleton className="h-11 rounded-field" />
    </Surface>
  );
}
FirstReport.Loading = FirstReportLoading;

function FirstReportError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('ai');

  return (
    <Surface>
      <QueryErrorFallback.Inline message={t('report.first.statusFailed')} reset={reset} />
    </Surface>
  );
}
FirstReport.Error = FirstReportError;
