import { ErrorCode } from "@aido/api/errors";

import { ApplicationException } from "#api/shared/application/application.exception";

/** 모델이 만들 할 일을 하나도 돌려주지 않았다. 예약을 환불했다 */
export function emptyGeneration(): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1302, { charged: false });
}

/** 결과를 만드는 사이 앱이 연결을 끊었다. 생성 도중에 끊긴 요청과 같은 코드로 끝낸다. 예약을 환불했다 */
export function requestAbandoned(cause: unknown): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1301, { charged: false }, { cause });
}

/** 환불하지 못해 차감 여부를 보장할 수 없다. details의 charged:false를 떼고 같은 코드로 던진다 */
export function chargeUnconfirmed(rejected: ApplicationException): ApplicationException {
  return new ApplicationException(rejected.errorCode, undefined, { cause: rejected });
}

export function authenticationRequired(): ApplicationException {
  return new ApplicationException(ErrorCode.AUTH_0107);
}

export function aiDataSharingConsentRequired(decision: string): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1311, { decision });
}
