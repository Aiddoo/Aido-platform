import {
  isFreeOfChargeError,
  isLimitedFeatureError,
} from '@src/features/billing/subscription/domains/entitlement.error';
import { isConnectivityError } from '@src/shared/errors';

import { canRetryPlanFailure, getVoicePlanFailure } from './voice.error';

/** AI가 할 일을 주지 못한 까닭 */
export type AiMiss =
  | { cause: 'quota-used-up' | 'consent-put-off' | 'offline' }
  /** AI는 읽었지만 할 일이 없었다 */
  | { cause: 'nothing-found'; isFreeOfCharge: boolean }
  /** `canRetry`는 같은 말을 다시 보내면 될 수 있는지다 */
  | { cause: 'failed'; isFreeOfCharge: boolean; canRetry: boolean };

/** 정리 요청이 실패한 까닭. 동의가 없다는 거절은 동의를 묻는 자리로 가므로 부르는 쪽이 먼저 가른다 */
export function toAiMiss(error: unknown): AiMiss {
  if (isLimitedFeatureError(error)) {
    return { cause: 'quota-used-up' };
  }
  if (isConnectivityError(error)) {
    return { cause: 'offline' };
  }
  return {
    cause: 'failed',
    isFreeOfCharge: isFreeOfChargeError(error),
    canRetry: canRetryPlanFailure(getVoicePlanFailure(error)),
  };
}
