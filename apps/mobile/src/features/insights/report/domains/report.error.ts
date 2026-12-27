import { ErrorCode } from '@aido/api/errors';
import { findLimitedFeatureByErrorCode } from '@src/features/billing/subscription/domains/entitlement.error';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { isApiError, isConnectivityError, ServerError } from '@src/shared/errors';

/** 지워졌거나 내 것이 아닌 리포트(AI_1304)는 다시 시도해도 같다 */
export function isReportUnavailableError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.AI_1304);
}

/** 프리미엄이 아니면 서버가 리포트를 주지 않는다(AI_1308). 구독이 끝난 뒤 예전 알림·링크로 열 때 온다 */
export function isReportPremiumRequiredError(error: unknown) {
  return findLimitedFeatureByErrorCode(error) === 'AI_REPORT';
}

/** 첫 리포트를 만들지 못한 까닭. `unconfirmed`만 서버가 만들었는지 모르고, 나머지는 저장하지 않아 기회가 남는다 */
export type FirstReportFailure =
  | 'noTodosLastWeek'
  | 'consentRequired'
  | 'aiFailed'
  | 'aiUnavailable'
  | 'unconfirmed'
  | 'unknown';

export function getFirstReportFailure(error: unknown): FirstReportFailure {
  // AI 업체 장애(AI_1301)는 503이라 서버 코드를 실은 ServerError로 온다
  if (error instanceof ServerError && error.serverCode === ErrorCode.AI_1301) {
    return 'aiUnavailable';
  }
  // 그 밖의 5xx(504 포함)와 끊김은 저장한 뒤에 났을 수 있다
  if (error instanceof ServerError || isConnectivityError(error)) {
    return 'unconfirmed';
  }
  if (!isApiError(error)) {
    return 'unknown';
  }
  if (isAiDataSharingConsentRequiredError(error)) {
    return 'consentRequired';
  }
  if (error.hasCode(ErrorCode.AI_1319)) {
    return 'noTodosLastWeek';
  }
  if (error.hasCode(ErrorCode.AI_1302)) {
    return 'aiFailed';
  }
  if (error.hasCode(ErrorCode.AI_1310)) {
    return 'aiUnavailable';
  }
  return 'unknown';
}
