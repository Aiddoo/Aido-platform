import type { ErrorCodeType } from "@aido/api/errors";
import type { Type } from "@nestjs/common";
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

export interface ApiSuccessResponseOptions<T = unknown> {
  /** HTTP 상태 코드 (기본값: 200) */
  status?: number;
  description?: string;
  type: z.ZodType<T> | Type<T>;
  isArray?: boolean;
}

export interface ApiCreatedSuccessResponseOptions<T = unknown> {
  description?: string;
  type: z.ZodType<T> | Type<T>;
}

export interface ApiErrorResponseOptions {
  errorCode: ErrorCodeType;
}
