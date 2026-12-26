import type { ErrorCodeType } from "@aido/api/errors";

import {
  ErrorCodedException,
  type ErrorCodedExceptionOptions,
} from "#api/shared/domain/exceptions/error-coded.exception";

/** 대상 없음·권한 없음·중복 요청처럼 유스케이스 진행이 실패할 때 쓴다 */
export class ApplicationException extends ErrorCodedException {
  constructor(errorCode: ErrorCodeType, details?: unknown, options?: ErrorCodedExceptionOptions) {
    super(errorCode, details, options);
    this.name = "ApplicationException";
  }
}
