import type { RestErrorResponse } from "@aido/api/common";
import { ErrorCode, type ErrorCodeType, Errors, toPublicErrorDetails } from "@aido/api/errors";
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { PinoLogger } from "nestjs-pino";
import { match } from "ts-pattern";

import { appConfig, type AppSettings } from "#api/platform/config/app.config";
import {
  classifyDatabaseError,
  databaseConstraint,
  databaseSqlState,
  isRecordNotFoundError,
} from "#api/platform/database/database-error.util";
import { DatabaseAlerts } from "#api/platform/database/database.alerts";
import type { HttpRequest, HttpResponse } from "#api/platform/http/http-request";
import { readRouteTemplate } from "#api/platform/http/request-route";
import { readRequestUserId } from "#api/platform/http/request-user-id";
import { ErrorMessageTranslator } from "#api/platform/i18n/error-message.translator";
import { HttpLogEvent, httpRequestPath } from "#api/platform/logging/http-log";
import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";
import { SENTRY_EXTRA, SENTRY_TAG } from "#api/platform/observability/sentry-keys";
import { ExceptionReporterPort } from "#api/shared/application/ports/exception-reporter.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  concurrentModification,
  internalServerError,
  invalidParameter,
  transientDatabaseFailure,
} from "./system.errors.js";

/**
 * 카탈로그에 상태별 공통 코드가 400(SYS_0002)·500(SYS_0001)뿐이고 출시 앱은 모르는 코드를 SYS_0001로 바꾼다.
 * 429는 "잠시 후 다시 시도" 안내를 유지하려고 출시 이후 응답해 온 SYS_0001로 둔다.
 */
function httpExceptionErrorCode(statusCode: number): ErrorCodeType {
  return statusCode >= HttpStatus.INTERNAL_SERVER_ERROR ||
    statusCode === HttpStatus.TOO_MANY_REQUESTS
    ? ErrorCode.SYS_0001
    : ErrorCode.SYS_0002;
}

function httpExceptionMessage(message: unknown): string {
  if (Array.isArray(message)) {
    return message.join(", ");
  }
  return String(message);
}

function isDatabaseFailure(exception: unknown): boolean {
  return (
    databaseSqlState(exception) != null ||
    isRecordNotFoundError(exception) ||
    classifyDatabaseError(exception) !== "unknown"
  );
}

/**
 * 업체 장애(AI_1301·WEATHER_1901)·DB 일시 장애(SYS_0005)처럼 코드로 분류해 던진 5xx는 던진 곳의 스택과 상관없이
 * 코드별 한 이슈로 모은다. 분류되지 않은 예외(SYS_0001)는 스택으로 모아 버그마다 이슈가 따로 생긴다.
 */
function classifiedFailureGroup(exception: unknown): string | undefined {
  return exception instanceof ErrorCodedException && exception.errorCode !== ErrorCode.SYS_0001
    ? `http-5xx.${exception.errorCode}`
    : undefined;
}

/** 모든 예외를 공유 오류 envelope로 바꾸고, 5xx만 예외 보고로 보낸다. */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  readonly #adapterHost: HttpAdapterHost;
  readonly #logger: PinoLogger;
  readonly #exposeErrorDetails: boolean;
  readonly #messages: ErrorMessageTranslator;
  readonly #exceptionReporter: ExceptionReporterPort;
  readonly #operationalAlert: OperationalAlertPort;

  constructor(
    adapterHost: HttpAdapterHost,
    logger: PinoLogger,
    @Inject(appConfig.KEY) app: Pick<AppSettings, "devTools">,
    messages: ErrorMessageTranslator,
    exceptionReporter: ExceptionReporterPort,
    operationalAlert: OperationalAlertPort,
  ) {
    this.#adapterHost = adapterHost;
    this.#logger = logger;
    this.#exposeErrorDetails = app.devTools.exposeErrorDetails;
    this.#messages = messages;
    this.#exceptionReporter = exceptionReporter;
    this.#operationalAlert = operationalAlert;
    this.#logger.setContext(GlobalExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const httpContext = host.switchToHttp();
    const response = httpContext.getResponse<HttpResponse>();
    const request = httpContext.getRequest<HttpRequest>();
    const { statusCode, errorResponse } = this.#toResponse(exception);

    const requestUserId = readRequestUserId(request);
    const userId = requestUserId ?? "anonymous";
    const requestPath = httpRequestPath(request.url);

    // 4xx는 앱이 처리하는 업무 거부라 보고하지 않는다
    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.#exceptionReporter.report(exception, {
        userId: requestUserId == null ? null : UserId.reconstitute(requestUserId),
        tags: {
          [SENTRY_TAG.HTTP_METHOD]: request.method,
          [SENTRY_TAG.HTTP_ROUTE]: readRouteTemplate(request) ?? "unmatched",
          [SENTRY_TAG.HTTP_STATUS_CODE]: String(statusCode),
          [SENTRY_TAG.ERROR_CODE]: errorResponse.error.code,
        },
        extras: { [SENTRY_EXTRA.ERROR_RESPONSE]: errorResponse },
        groupKey: classifiedFailureGroup(exception),
      });
    }

    const logFields = {
      event: HttpLogEvent.REQUEST_FAILED,
      method: request.method,
      path: requestPath,
      statusCode,
      errorCode: errorResponse.error.code,
      userId,
    };
    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.#logger.error(
        {
          ...logFields,
          errorType: exception instanceof Error ? exception.name : "UnknownError",
          stack:
            exception instanceof Error
              ? exception.stack?.match(/^\s+at .+$/gm)?.join("\n")
              : undefined,
        },
        "HTTP 요청 실패",
      );
    } else {
      this.#logger.warn(logFields, "HTTP 요청 거부");
    }

    this.#adapterHost.httpAdapter.reply(response, errorResponse, statusCode);
  }

  #toResponse(exception: unknown): { statusCode: number; errorResponse: RestErrorResponse } {
    if (exception instanceof ErrorCodedException) {
      return this.#toRestErrorResponse(exception);
    }
    if (exception instanceof HttpException) {
      return this.#fromHttpException(exception);
    }
    if (isDatabaseFailure(exception)) {
      return this.#toRestErrorResponse(this.#mapDatabaseError(exception));
    }
    const errorMessage =
      exception instanceof Error ? exception.message : Errors[ErrorCode.SYS_0001].message;
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      errorResponse: {
        success: false,
        error: {
          code: ErrorCode.SYS_0001,
          message: this.#messages.translate(ErrorCode.SYS_0001),
          ...(this.#exposeErrorDetails && { details: errorMessage }),
        },
        timestamp: Date.now(),
      },
    };
  }

  /** 검증 파이프·없는 route·throttler 문구는 출시 계약이라 그대로 둔다. */
  #fromHttpException(exception: HttpException): {
    statusCode: number;
    errorResponse: RestErrorResponse;
  } {
    const statusCode = exception.getStatus();
    const exceptionResponse = exception.getResponse();
    const hasMessage = typeof exceptionResponse === "object" && "message" in exceptionResponse;
    return {
      statusCode,
      errorResponse: {
        success: false,
        error: {
          code: httpExceptionErrorCode(statusCode),
          message: hasMessage ? httpExceptionMessage(exceptionResponse.message) : exception.message,
          ...(hasMessage && this.#exposeErrorDetails && { details: exceptionResponse }),
        },
        timestamp: Date.now(),
      },
    };
  }

  #toRestErrorResponse(exception: ErrorCodedException): {
    statusCode: number;
    errorResponse: RestErrorResponse;
  } {
    const definition = Errors[exception.errorCode];
    // 운영에서는 앱이 계약으로 쓰는 코드의 검증된 상세만 내보낸다
    const details = this.#exposeErrorDetails
      ? exception.details
      : toPublicErrorDetails(exception.errorCode, exception.details);
    return {
      statusCode: definition.httpStatus,
      errorResponse: {
        success: false,
        error: {
          code: exception.errorCode,
          message: this.#messageOf(exception),
          // oxlint-disable-next-line aido/no-strict-nullish -- undefined는 비공개로 숨긴 상세, null은 담아 보낸 값이라 구분한다
          ...(details !== undefined && { details }),
        },
        timestamp: Date.now(),
      },
    };
  }

  /** 코드의 기본 문구는 요청 언어로 바꾸고, 던진 곳이 정한 문구는 그대로 둔다. */
  #messageOf(exception: ErrorCodedException): string {
    const isCustomMessage =
      exception.message !== "" && exception.message !== Errors[exception.errorCode].message;
    return isCustomMessage ? exception.message : this.#messages.translate(exception.errorCode);
  }

  #mapDatabaseError(error: unknown): ErrorCodedException {
    if (isRecordNotFoundError(error)) {
      return invalidParameter(
        this.#exposeErrorDetails ? { reason: "Record to update/delete not found" } : undefined,
      );
    }
    return match(classifyDatabaseError(error))
      .with("unique-violation", () => this.#mapUniqueConstraintError(error))
      .with("foreign-key-violation", () => {
        this.#logger.warn({
          event: PlatformLogEvent.DATABASE_FOREIGN_KEY_VIOLATED,
          constraint: databaseConstraint(error) ?? "unknown",
        });
        return invalidParameter(
          this.#exposeErrorDetails ? { reason: "Referenced record does not exist" } : undefined,
        );
      })
      .with("unstorable-input", () => {
        this.#logger.warn({
          event: PlatformLogEvent.DATABASE_INPUT_UNSTORABLE,
          sqlState: databaseSqlState(error),
        });
        return invalidParameter(
          this.#exposeErrorDetails ? { reason: "Value cannot be stored" } : undefined,
        );
      })
      .with(
        "connection",
        "pool-timeout",
        "query-timeout",
        "statement-timeout",
        "lock-timeout",
        (kind) => {
          this.#logger.warn({
            event: PlatformLogEvent.DATABASE_TRANSIENT_FAILURE,
            kind,
            sqlState: databaseSqlState(error) ?? "none",
          });
          return transientDatabaseFailure(this.#exposeErrorDetails ? { kind } : undefined);
        },
      )
      .with("check-violation", "serialization-failure", "deadlock", "unknown", () => {
        const sqlState = databaseSqlState(error);
        this.#logger.warn({
          event: PlatformLogEvent.DATABASE_ERROR_UNHANDLED,
          sqlState: sqlState ?? "unknown",
        });
        return internalServerError(this.#exposeErrorDetails ? { sqlState } : undefined);
      })
      .exhaustive();
  }

  /** 저장소가 번역하지 않은 unique 충돌은 SYS_0004 + 경보다. 저장소가 자기 제약을 번역한다. */
  #mapUniqueConstraintError(error: unknown): ErrorCodedException {
    const constraint = databaseConstraint(error) ?? "unknown";
    this.#logger.warn({ event: PlatformLogEvent.DATABASE_UNIQUE_CONSTRAINT_UNKNOWN, constraint });
    this.#operationalAlert.raise({
      ...DatabaseAlerts.UNIQUE_CONSTRAINT_UNKNOWN,
      tags: { constraint },
    });
    return concurrentModification();
  }
}
