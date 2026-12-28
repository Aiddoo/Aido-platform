import type { OAUTH_PROVIDERS } from "@aido/api/vocabulary";
import type { Logger } from "@nestjs/common";
import { z } from "zod";

import { toErrorType } from "#api/shared/application/utils/error-message.util";
import { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";

import { LinkedAccountsLogEvent } from "../../application/linked-accounts.log-events.js";

const providerErrorCode = z
  .string()
  .regex(/^[A-Za-z0-9_.-]{1,64}$/)
  .optional()
  .catch(undefined);
const providerErrorSchema = z.object({ error_code: providerErrorCode, error: providerErrorCode });

export function readOAuthProviderError(body: unknown): string | undefined {
  const result = providerErrorSchema.safeParse(body);
  return result.data?.error_code ?? result.data?.error;
}

// 공급자 오류 원문에는 토큰 payload가 섞일 수 있어 오류 종류·코드만 남긴다
export function logOAuthTokenVerifyFailed(
  logger: Pick<Logger, "error">,
  failure: {
    readonly provider: (typeof OAUTH_PROVIDERS)[number];
    readonly error: unknown;
    readonly reason?: "expired" | "invalid";
  },
): void {
  const { provider, error, reason } = failure;
  logger.error({
    event: LinkedAccountsLogEvent.OAUTH_TOKEN_VERIFY_FAILED,
    provider,
    ...(reason != null && { reason }),
    errorType: toErrorType(error),
    ...(error instanceof ErrorCodedException && { errorCode: error.errorCode }),
  });
}
