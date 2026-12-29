import { INQUIRY_CATEGORY } from '@aido/api/vocabulary';
import { useTrack } from '@src/shared/analytics';
import { ENV } from '@src/shared/config/env';
import { getNowInstant } from '@src/shared/date/clock';
import { getErrorDiagnosis } from '@src/shared/errors';
import type { ErrorDiagnosis } from '@src/shared/errors/error-diagnosis';
import { useScreenName } from '@src/shared/hooks/use-screen-name';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { t, useTranslation } from '@src/shared/i18n';
import { openEntryHref } from '@src/shared/navigation/open-entry-href';
import { createDiagnosticCode } from '@src/shared/utils/create-diagnostic-code';
import { noop } from 'es-toolkit';
import type { Href } from 'expo-router';
import { type ComponentProps, createContext, use } from 'react';
import { ErrorBoundaryContext } from 'react-error-boundary';

import { Result } from '../result/result';
import { TextButton } from '../text-button/text-button';
import { VStack } from '../v-stack/v-stack';
import { useQueryErrorGroup } from './query-error-group';

/** 한 번은 다시 시도로 풀리는 일이 많아 이만큼 실패한 뒤에 문의를 권한다 */
const INQUIRY_FAILURE_COUNT = 2;

/** 같은 경계가 실패한 횟수. 경계 밖에서는 셀 수 없어 바로 문의를 권한다 */
export const FailureCountContext = createContext(INQUIRY_FAILURE_COUNT);

interface ErrorInquiryDraftInput {
  diagnosis: ErrorDiagnosis;
  /** 플랫폼·앱 버전·시각을 담은 진단 코드(`createDiagnosticCode`) */
  diagnosticCode: string;
}

interface QueryErrorActionsProps {
  onRetry: () => void;
  /** 기본은 문의 화면으로 이동. 시트 안에서는 먼저 닫고 받은 href로 이동하도록 바꿔 준다 */
  onInquiry?: ((href: Href) => void) | undefined;
  /** 다시 시도 버튼의 testID */
  testID?: string;
}

export function QueryErrorActions({ onRetry, onInquiry, testID }: QueryErrorActionsProps) {
  return (
    <VStack align="center" gap={12}>
      <QueryErrorActions.Retry testID={testID} onPress={onRetry} />
      <QueryErrorActions.Inquiry onPress={onInquiry} />
    </VStack>
  );
}

interface QueryErrorActionsRetryProps extends Omit<
  ComponentProps<typeof Result.Button>,
  'children' | 'onPress'
> {
  onPress: () => void;
}

function QueryErrorActionsRetry({ onPress, ...props }: QueryErrorActionsRetryProps) {
  const { t } = useTranslation('common');
  const retry = useRetryPress(onPress);

  return (
    <Result.Button variant="tertiary" onPress={retry} {...props}>
      {t('actions.retry')}
    </Result.Button>
  );
}
QueryErrorActions.Retry = QueryErrorActionsRetry;

/** 누른 화면을 남기고, `QueryErrorGroup` 안이면 함께 실패한 조회도 다시 받는다 */
export function useRetryPress(onRetry: () => void = noop) {
  const { trackEvent } = useTrack();
  const screenName = useScreenName();
  const group = useQueryErrorGroup();

  return () => {
    trackEvent('error_fallback_retry_tapped', { screen_name: screenName });
    onRetry();
    group?.retryAll();
  };
}

/** 같은 곳이 거듭 실패할 때만 보인다 */
function QueryErrorActionsInquiry({
  onPress = openInquiry,
}: {
  onPress?: ((href: Href) => void) | undefined;
}) {
  const { t } = useTranslation('common');
  const getInquiryHref = useBugReportInquiryHref();
  const inquire = useSingleTap(() => onPress(getInquiryHref()));

  if (use(FailureCountContext) < INQUIRY_FAILURE_COUNT) {
    return null;
  }

  return (
    <TextButton size="sm" className="self-center" testID="query-error-inquiry" onPress={inquire}>
      {t('errorBoundary.inquiry')}
    </TextButton>
  );
}
QueryErrorActions.Inquiry = QueryErrorActionsInquiry;

/** 경계가 받은 오류의 진단 값을 본문 첫 줄에 담아 되묻는 일을 줄인다. 경계 밖에서는 진단 코드만 담는다 */
function useBugReportInquiryHref(): () => Href {
  const error = use(ErrorBoundaryContext)?.error ?? null;

  return () => ({
    pathname: '/settings/inquiry',
    params: {
      category: INQUIRY_CATEGORY.BUG_REPORT,
      content: toErrorInquiryDraft({
        diagnosis: getErrorDiagnosis(error),
        diagnosticCode: createDiagnosticCode({
          platform: ENV.PLATFORM,
          appVersion: ENV.APP_VERSION ?? null,
          occurredAt: getNowInstant(),
        }),
      }),
    },
  });
}

// 탭 안에서는 그 탭에 쌓고, 탭 위 화면(알림함·할 일 상세·결제)에서는 그 화면을 닫고 탭 묶음 하나 안에서 연다
function openInquiry(href: Href) {
  openEntryHref(href);
}

/** 서버 로그·Sentry를 찾을 값만 담고 사용자·기기 식별자와 오류 문구는 넣지 않는다 */
function toErrorInquiryDraft({
  diagnosis: { code, requestId },
  diagnosticCode,
}: ErrorInquiryDraftInput): string {
  const details = [
    t('common:errorBoundary.inquiryDraft.diagnosticCode', { value: diagnosticCode }),
    ...(code == null ? [] : [t('common:errorBoundary.inquiryDraft.errorCode', { value: code })]),
    ...(requestId == null
      ? []
      : [t('common:errorBoundary.inquiryDraft.requestId', { value: requestId })]),
  ];
  return t('common:errorBoundary.inquiryDraft.body', { details: details.join(' / ') });
}
