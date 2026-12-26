import { ErrorCode } from '@aido/api/errors';
import { findTodoSeriesFailure } from '@src/features/planning/todo/domains/todo-series.error';
import { isApiError, isConnectivityError, ServerError } from '@src/shared/errors';

export type VoicePlanFailure =
  | 'network'
  | 'consent-required'
  | 'limit'
  | 'too-long'
  | 'in-progress'
  | 'rejected'
  | 'key-conflict'
  | 'memo-limit'
  | 'ai-unavailable'
  | 'unknown';

/** 같은 키로 다른 내용을 보냈다. 내용을 고쳐 다시 보낼 때는 새 키를 만든다 */
export function isPlanKeyConflictError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.AI_1318);
}

/** 아직 처리 중이다. 같은 키로 잠시 뒤 다시 물으면 처음 요청의 결과를 받는다 */
export function isPlanInProgressError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.AI_1314);
}

/** 고른 카테고리가 다른 기기에서 지워졌다. 카테고리를 다시 받아 고치면 저장된다 */
export function isPlanCategoryMissingError(error: unknown) {
  return isApiError(error) && error.hasCode(ErrorCode.AI_1315);
}

/** `not-sent`는 보내지도 못했고, `unconfirmed`는 답을 받지 못해 저장됐는지 모른다 */
export type AddingProblem = 'not-sent' | 'refused' | 'unconfirmed' | 'repeat-limit';

export function getAddingProblem(error: unknown): AddingProblem {
  if (findTodoSeriesFailure(error) === 'limit') {
    return 'repeat-limit';
  }
  // 새 키로 보내면 된다. 앞 키로는 저장되지 않았다
  if (isPlanKeyConflictError(error)) {
    return 'not-sent';
  }
  return isPlanApplyRefusedError(error) ? 'refused' : 'unconfirmed';
}

/** 서버가 저장 요청을 거절했다(4xx). 5xx와 끊김은 저장됐을 수 있어 답을 모르는 것으로 둔다 */
export function isPlanApplyRefusedError(error: unknown) {
  return isApiError(error);
}

/** AI 업체가 모두 응답하지 못했다(503). 5xx라 ApiError가 아니라 서버 코드를 실은 ServerError로 온다 */
function isAiUnavailableServerError(error: unknown) {
  return error instanceof ServerError && error.serverCode === ErrorCode.AI_1301;
}

export function getVoicePlanFailure(error: unknown): VoicePlanFailure {
  if (isConnectivityError(error)) {
    return 'network';
  }
  if (isAiUnavailableServerError(error)) {
    return 'ai-unavailable';
  }
  // 그 밖의 5xx(DB 과부하 등)와 계약과 다른 응답은 AI 탓으로 단정하지 않는다
  if (!isApiError(error)) {
    return 'unknown';
  }
  if (error.hasCode(ErrorCode.AI_1311)) {
    return 'consent-required';
  }
  if (error.hasCode(ErrorCode.AI_1303) || error.hasCode(ErrorCode.AI_1313)) {
    return 'limit';
  }
  if (error.hasCode(ErrorCode.AI_1312)) {
    return 'too-long';
  }
  if (isPlanInProgressError(error)) {
    return 'in-progress';
  }
  if (error.hasCode(ErrorCode.AI_1315)) {
    return 'rejected';
  }
  if (isPlanKeyConflictError(error)) {
    return 'key-conflict';
  }
  if (error.hasCode(ErrorCode.MEMO_2003)) {
    return 'memo-limit';
  }
  if (error.hasCode(ErrorCode.AI_1302) || error.hasCode(ErrorCode.AI_1310)) {
    return 'ai-unavailable';
  }
  return 'unknown';
}

/** 같은 글자를 다시 보내도 소용없는 실패인지. 너무 긴 글은 서버가 다시 받아 주지 않는다 */
export function canRetryPlanFailure(cause: VoicePlanFailure) {
  return cause !== 'too-long';
}
