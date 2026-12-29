import type { Logger } from "@nestjs/common";

import {
  CONNECTION_TIMEOUT_MESSAGE,
  POOL_TIMEOUT_MESSAGE,
} from "#api/platform/database/database-error.util";
import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";

// pg-boss는 worker 오류에 큐 이름을 붙이고 일반 객체로 넘긴다.
function matchesTimeout(message: unknown, expected: string): boolean {
  return (
    typeof message === "string" &&
    (message === expected || message.startsWith(`${expected} (Queue: `))
  );
}

// DB 연결이 끊기면 pg-boss 워커마다 폴링할 때 같은 오류를 낸다.
export class PgBossErrorLogSampler {
  readonly #logger: Pick<Logger, "error">;
  readonly #intervalMs: number;
  #windowStartedAt = Number.NEGATIVE_INFINITY;
  #suppressed = 0;
  #waitTimeoutCount = 0;
  #connectionTimeoutCount = 0;

  constructor(logger: Pick<Logger, "error">, intervalMs = 30_000) {
    this.#logger = logger;
    this.#intervalMs = intervalMs;
  }

  error(error: unknown): void {
    const message: unknown = Reflect.get(Object(error), "message");
    if (matchesTimeout(message, POOL_TIMEOUT_MESSAGE)) {
      this.#waitTimeoutCount++;
    } else if (matchesTimeout(message, CONNECTION_TIMEOUT_MESSAGE)) {
      this.#connectionTimeoutCount++;
    }
    const now = Date.now();
    if (now - this.#windowStartedAt < this.#intervalMs) {
      this.#suppressed++;
      return;
    }
    this.#logger.error({
      event: PlatformLogEvent.JOB_RUNTIME_ERRORED,
      backend: "postgres",
      ...describeRuntimeError(error),
      suppressed: this.#suppressed,
    });
    this.#windowStartedAt = now;
    this.#suppressed = 0;
  }

  takeTimeoutCounts() {
    const counts = {
      reportedWaitTimeoutCount: this.#waitTimeoutCount,
      reportedConnectionTimeoutCount: this.#connectionTimeoutCount,
    };
    this.#waitTimeoutCount = 0;
    this.#connectionTimeoutCount = 0;
    return counts;
  }
}

// 워커 오류는 pg-boss가 Error를 일반 객체로 펼쳐 넘겨 name이 빠진다. message에는 DB 주소가 있어 남기지 않는다
function describeRuntimeError(error: unknown) {
  const source: object = Object(error);
  const name: unknown = Reflect.get(source, "name");
  const code: unknown = Reflect.get(source, "code");
  const queue: unknown = Reflect.get(source, "queue");
  // PostgreSQL이 보낸 오류만 severity가 있고 그 code는 SQLSTATE다. 나머지 code는 Node 네트워크 오류다
  const isServerError = typeof Reflect.get(source, "severity") === "string";
  return {
    errorType: typeof name === "string" ? name : "UnknownError",
    ...(typeof code === "string" && isServerError && { sqlState: code }),
    ...(typeof code === "string" && !isServerError && { networkCode: code }),
    ...(typeof queue === "string" && { queue }),
  };
}
