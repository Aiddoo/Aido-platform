import { HttpStatus } from '@aido/api/errors';
import { ERROR_REPORT_MESSAGES } from '@src/core/observability/telemetry-keys';
import type { ErrorReporter } from '@src/core/ports/error-reporter';
import { useErrorReporter } from '@src/shared/di/shared-di-context';
import {
  classifyError,
  getErrorDiagnosis,
  getErrorMessage,
  reportUnexpectedError,
} from '@src/shared/errors';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { QueryErrorResetBoundary, useQueryErrorResetBoundary } from '@tanstack/react-query';
import { isEqual } from 'es-toolkit';
import { type ReactNode, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { match } from 'ts-pattern';

import {
  LeftoverQueryErrorsContext,
  type QueryErrorResetScope,
  RetryLeftoverQueryError,
  useLeftoverQueryErrors,
} from './leftover-query-errors';
import { FailureCountContext } from './query-error-actions';
import { QueryErrorFallback } from './query-error-fallback';
import { useQueryErrorGroup } from './query-error-group';

/** 던져진 것이 Error라는 보장이 없어 error는 unknown이다. 좁히려면 shared/errors의 판별 함수를 거친다 */
export interface QueryErrorFallbackProps {
  error: unknown;
  reset: () => void;
}

interface QueryErrorBoundaryProps {
  children: ReactNode;
  fallback?: (props: QueryErrorFallbackProps) => ReactNode;
  /** 보는 대상. 바뀌면 이전 대상의 fallback을 풀고, 새 대상이 전에 실패했으면 새로 받는다 */
  resetKeys?: unknown[];
  /**
   * 다시 시도가 풀어 주는 조회 오류의 범위. 기본(`own`)은 이 경계 안이다. 바깥 경계가 맡은 조회를 안에서도 그리는
   * 안쪽 경계는 `parent`로 바깥 범위를 함께 쓴다. 범위가 갈리면 바깥 다시 시도 뒤에도 안쪽이 그 조회를 다시 받지 않고
   * 남은 오류를 그대로 던진다(TanStack `retryOnMount`)
   */
  resetScope?: QueryErrorResetScope;
}

export function QueryErrorBoundary({
  children,
  fallback,
  resetKeys,
  resetScope = 'own',
}: QueryErrorBoundaryProps) {
  const errorReporter = useErrorReporter();
  const isOnline = useIsOnline();
  const parentResetScope = useQueryErrorResetBoundary();
  const leftoverErrors = useLeftoverQueryErrors(resetScope);
  const group = useQueryErrorGroup();
  const [failureCount, setFailureCount] = useState(0);
  const lastErrorRef = useRef<unknown>(null);
  const [shownKeys, setShownKeys] = useState(resetKeys);

  if (!isEqual(shownKeys, resetKeys)) {
    setShownKeys(resetKeys);
    setFailureCount(0);
    leftoverErrors.reread();
  }

  const renderBoundary = (reset: () => void) => (
    <ErrorBoundary
      onReset={() => {
        lastErrorRef.current = null;
        reset();
      }}
      // 연결이 바뀌면 다시 그린다: 오프라인이면 쿼리가 멈춰 로딩을, 복귀하면 새로 불러온다
      resetKeys={[...(resetKeys ?? []), isOnline, group?.attempt]}
      onError={(error) => {
        // 한 조회를 두 곳에서 그리면 같은 오류가 자리마다 던져진다. 다시 시도하기 전까지는 한 번의 실패다
        if (leftoverErrors.has(error) || lastErrorRef.current === error) {
          return;
        }
        lastErrorRef.current = error;
        reportBoundaryError(errorReporter, error);
        setFailureCount((count) => count + 1);
      }}
      fallbackRender={({ error, resetErrorBoundary }) => {
        // reset하지 않은 새 경계에서 TanStack은 캐시에 남은 오류를 다시 받지 않고 던진다(`retryOnMount: false`)
        if (leftoverErrors.has(error)) {
          return (
            <RetryLeftoverQueryError
              onRetry={() => {
                leftoverErrors.clear(error);
                resetErrorBoundary();
              }}
            />
          );
        }
        return (
          <FailureCountContext value={failureCount}>
            {fallback ? (
              <Fallback render={fallback} error={error} reset={resetErrorBoundary} />
            ) : (
              <QueryErrorFallback reset={resetErrorBoundary} />
            )}
          </FailureCountContext>
        );
      }}
    >
      <LeftoverQueryErrorsContext value={leftoverErrors}>{children}</LeftoverQueryErrorsContext>
    </ErrorBoundary>
  );

  return match(resetScope)
    .with('parent', () => renderBoundary(parentResetScope.reset))
    .with('own', () => (
      <QueryErrorResetBoundary>{({ reset }) => renderBoundary(reset)}</QueryErrorResetBoundary>
    ))
    .exhaustive();
}

/** 함수를 그대로 호출하면 React가 훅 디스패처를 걸어 주지 않아 fallback이 훅을 쓰는 순간 "Invalid hook call"로 터진다 */
function Fallback({
  render,
  ...props
}: QueryErrorFallbackProps & { render: (props: QueryErrorFallbackProps) => ReactNode }) {
  return <>{render(props)}</>;
}

/** 경계가 받은 오류를 종류마다 한 번 남긴다. 이슈는 예상하지 못한 오류뿐이다 */
function reportBoundaryError(errorReporter: ErrorReporter, error: unknown) {
  match(classifyError(error).kind)
    // 로컬에 담기는 일시적 401은 이슈 대신 warning 메시지로 남긴다. 이슈면 콜드 스타트마다 알림이 울리고, 무음이면 추적하지 못한다
    .with('auth-expired', () =>
      errorReporter.captureMessage(ERROR_REPORT_MESSAGES.QUERY_BOUNDARY_AUTH_CONTAINED, {
        severity: 'warning',
        feature: 'error_boundary',
        statusCode: HttpStatus.UNAUTHORIZED,
      }),
    )
    // 404·403(없음·볼 수 없음·기능 꺼짐)처럼 다시 해도 같은 업무 상태다. fallback이 안내한다
    .with('expected', () => {
      const { code, status } = getErrorDiagnosis(error);
      errorReporter.addBreadcrumb({
        category: 'http',
        message: 'query_boundary_expected_state',
        data: { code, statusCode: status },
      });
    })
    .with('connectivity', () =>
      errorReporter.addBreadcrumb({
        category: 'network',
        level: 'warning',
        message: 'query_boundary_connectivity',
        data: { error: getErrorMessage(error) },
      }),
    )
    .with('unexpected', () => reportUnexpectedError(errorReporter, error, 'error_boundary'))
    .exhaustive();
}
