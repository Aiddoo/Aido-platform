import { ErrorCode, HttpStatus } from '@aido/api/errors';
import { isApiError } from '@src/core/errors/api-error';
import {
  isFreeOfChargeError,
  isLimitedFeatureError,
} from '@src/features/billing/subscription/domains/entitlement.error';
import { findTodoSeriesFailure } from '@src/features/planning/todo/domains/todo-series.error';
import { isConnectivityError, ServerError } from '@src/shared/errors/infra-error';

import type { AiMiss } from './ai-miss.model';
import type { AddingProblem } from './quick-voice.model';
import type { DigestStopReason } from './voice-note.model';

export type VoicePlanFailure =
  | 'network'
  | 'consent-required'
  | 'limit'
  | 'too-long'
  | 'in-progress'
  | 'rejected'
  | 'key-conflict'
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
  if (error.hasCode(ErrorCode.AI_1302) || error.hasCode(ErrorCode.AI_1310)) {
    return 'ai-unavailable';
  }
  return 'unknown';
}

interface QuickPlanFailure {
  miss: AiMiss;
  shouldClearRequest: boolean;
}

export function getQuickPlanFailure(error: unknown): QuickPlanFailure {
  // 한도에 걸린 요청은 서버가 받지 않았다. 구독한 뒤에는 새 키로 보낸다
  if (isLimitedFeatureError(error)) {
    return { miss: { cause: 'quota-used-up' }, shouldClearRequest: true };
  }
  const failure = getVoicePlanFailure(error);
  if (failure === 'network') {
    return { miss: { cause: 'offline' }, shouldClearRequest: false };
  }
  return {
    miss: {
      cause: 'failed',
      isFreeOfCharge: isFreeOfChargeError(error),
      canRetry: failure !== 'too-long',
    },
    shouldClearRequest: failure === 'key-conflict',
  };
}

type DigestFailure =
  /** 서버가 아직 만들고 있거나(AI_1314) 답을 받지 못했다 */
  | { type: 'unfinished' }
  /** 하루 한도에 걸리면 기다릴 시간이 오지 않아 null이다 */
  | { type: 'rate-limited'; retryAfterMs: number | null }
  | { type: 'refused'; reason: DigestStopReason }
  /** 같은 키에 다른 내용이거나 7일이 지난 키다(AI_1318) */
  | { type: 'stale-key' };

/** 정리 답마다 갈 곳. AI_1313은 429이고 AI_1301은 503이라 상태 번호보다 오류 코드를 먼저 본다 */
export function toDigestFailure(error: unknown): DigestFailure {
  // 답이 없거나 서버가 넘어졌으면 결과가 남아 있을 수 있어 같은 키로 다시 묻는다
  if (isConnectivityError(error)) {
    return { type: 'unfinished' };
  }
  if (error instanceof ServerError) {
    return isFreeOfChargeError(error) ? { type: 'refused', reason: 'ai' } : { type: 'unfinished' };
  }
  if (!isApiError(error)) {
    return { type: 'refused', reason: 'ai' };
  }
  if (error.hasCode(ErrorCode.AI_1313)) {
    return { type: 'refused', reason: 'quota' };
  }
  if (error.hasCode(ErrorCode.AI_1311)) {
    return { type: 'refused', reason: 'consent' };
  }
  if (error.hasCode(ErrorCode.AI_1312)) {
    return { type: 'refused', reason: 'too-long' };
  }
  if (isPlanKeyConflictError(error)) {
    return { type: 'stale-key' };
  }
  // 401은 세션이 끝난 것이다. 키를 남겨 두면 다시 로그인한 뒤 이어진다
  if (isPlanInProgressError(error) || error.status === HttpStatus.UNAUTHORIZED) {
    return { type: 'unfinished' };
  }
  if (error.hasCode(ErrorCode.AI_1302) || error.hasCode(ErrorCode.AI_1310)) {
    return isFreeOfChargeError(error) ? { type: 'refused', reason: 'ai' } : { type: 'unfinished' };
  }
  return error.status === HttpStatus.TOO_MANY_REQUESTS
    ? { type: 'rate-limited', retryAfterMs: error.retryAfterMs }
    : { type: 'refused', reason: 'ai' };
}
