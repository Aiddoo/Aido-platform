import type { ErrorCodeType } from "@aido/api/errors";
import type { z } from "zod";

export interface ApiDocOptions {
  summary: string;
  description?: string;
  /** API 고유 식별자 (클라이언트 SDK 생성 시 사용) */
  operationId?: string;
  deprecated?: boolean;
  /** 공통 에러 응답(400, 500) 자동 포함 여부 (기본값: true) */
  includeCommonErrors?: boolean;
}

export interface ApiSuccessResponseOptions {
  readonly status?: number;
  readonly description?: string;
  readonly type: z.ZodType;
}

export interface ApiErrorResponseOptions {
  errorCode: ErrorCodeType;
}
