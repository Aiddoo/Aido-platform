import { ErrorCode, type ErrorCodeType, Errors } from "@aido/api/errors";
import { HttpStatus } from "@nestjs/common";
import { DECORATORS } from "@nestjs/swagger";

import { EXAMPLE_TIMESTAMP } from "../constants/swagger.constant.js";
import type { ApiErrorResponseOptions } from "../interfaces/swagger.interface.js";

interface DocumentedError {
  readonly code: ErrorCodeType;
  readonly message: string;
}

const THROTTLED_DESCRIPTION = "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";

/** 핸들러별·상태별로 문서화한 오류. 데코레이터 순서와 상관없이 한 상태의 코드를 모두 모은다. */
const documentedErrors = new WeakMap<object, Map<number, DocumentedError[]>>();

function createErrorSchema(errors: readonly [DocumentedError, ...DocumentedError[]]) {
  const [first] = errors;
  const code =
    errors.length === 1
      ? { type: "string", example: first.code }
      : { type: "string", example: first.code, enum: errors.map((error) => error.code) };

  return {
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      error: {
        type: "object",
        properties: {
          code,
          message: { type: "string", example: first.message },
          details: { type: "object", nullable: true, example: null },
        },
        required: ["code", "message"],
      },
      timestamp: { type: "number", example: EXAMPLE_TIMESTAMP },
    },
    required: ["success", "error", "timestamp"],
  };
}

function createErrorResponse(errors: readonly [DocumentedError, ...DocumentedError[]]) {
  const [first] = errors;
  if (errors.length === 1) {
    return { description: first.message, schema: createErrorSchema(errors) };
  }

  return {
    description: errors.map((error) => `${error.code}: ${error.message}`).join("\n\n"),
    schema: createErrorSchema(errors),
    examples: Object.fromEntries(
      errors.map((error) => [
        error.code,
        {
          summary: error.message,
          value: {
            success: false,
            error: { code: error.code, message: error.message, details: null },
            timestamp: EXAMPLE_TIMESTAMP,
          },
        },
      ]),
    ),
  };
}

/**
 * 상태별 오류 코드를 모아 그 상태의 응답 하나로 다시 쓴다.
 *
 * Swagger의 ApiResponse는 같은 상태를 `{ ...이전, ...나중 }`으로 합쳐 schema는 마지막 것만,
 * 설명은 이어 붙여 남긴다. 그래서 응답을 합치지 않고 지금까지 모은 코드 전체로 교체한다.
 * 코드가 하나면 `error.code` example, 둘 이상이면 코드 순 enum과 코드별 examples로 선언한다.
 */
export function documentErrors(
  status: HttpStatus,
  errors: readonly DocumentedError[],
): MethodDecorator {
  return (_target, _key, descriptor) => {
    const handler: unknown = descriptor.value;
    if (typeof handler !== "function") {
      return descriptor;
    }

    const byStatus = documentedErrors.get(handler) ?? new Map<number, DocumentedError[]>();
    const previous = byStatus.get(status) ?? [];
    // 데코레이터 순서와 상관없이 문서가 같도록 코드 순으로 둔다
    const merged = [
      ...previous,
      ...errors.filter((error) => !previous.some((known) => known.code === error.code)),
    ].toSorted((left, right) => left.code.localeCompare(right.code));
    byStatus.set(status, merged);
    documentedErrors.set(handler, byStatus);

    const [first, ...rest] = merged;
    if (first == null) {
      return descriptor;
    }
    const responses: unknown = Reflect.getMetadata(DECORATORS.API_RESPONSE, handler);
    Reflect.defineMetadata(
      DECORATORS.API_RESPONSE,
      {
        ...(typeof responses === "object" && responses != null ? responses : {}),
        [status]: createErrorResponse([first, ...rest]),
      },
      handler,
    );
    return descriptor;
  };
}

/** 오류 코드 하나를 그 코드가 실제로 나가는 HTTP 상태에 문서화한다. */
export function ApiErrorResponse({ errorCode }: ApiErrorResponseOptions): MethodDecorator {
  const { httpStatus, message } = Errors[errorCode];
  return documentErrors(httpStatus, [{ code: errorCode, message }]);
}

/** 요청 한도 초과다. 전역 필터가 출시 이후 429에 SYS_0001(원래 500)을 담아 와서 코드에서 상태를 얻을 수 없다. */
export function ApiThrottledError(): MethodDecorator {
  return documentErrors(HttpStatus.TOO_MANY_REQUESTS, [
    { code: ErrorCode.SYS_0001, message: THROTTLED_DESCRIPTION },
  ]);
}
