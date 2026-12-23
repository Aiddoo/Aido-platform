import { ErrorCode } from '@aido/api/errors';
import { findLimitedFeatureByErrorCode } from '@src/features/billing/subscription/domains/entitlement.error';
import { isApiError } from '@src/shared/errors';

/** 지워졌거나 내 것이 아닌 리포트(AI_1304)는 다시 시도해도 같다 */
export function isReportUnavailableError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.AI_1304);
}

/** 프리미엄이 아니면 서버가 리포트를 주지 않는다(AI_1308). 구독이 끝난 뒤 예전 알림·링크로 열 때 온다 */
export function isReportPremiumRequiredError(error: unknown) {
  return findLimitedFeatureByErrorCode(error) === 'AI_REPORT';
}
