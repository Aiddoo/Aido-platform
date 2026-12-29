import { createHistogram, type RecordableHistogram } from "node:perf_hooks";

import { Logger } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import { Pool, type PoolClient, type PoolConfig } from "pg";

import type { databaseConfig } from "#api/platform/config/database.config";
import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";

import {
  classifyDatabaseError,
  CONNECTION_TIMEOUT_MESSAGE,
  databaseSqlState,
  POOL_TIMEOUT_MESSAGE,
} from "./database-error.util.js";

export interface PostgresPoolOptions {
  readonly applicationName?: string;
  readonly max?: number;
  readonly idleTimeoutMs?: number;
  readonly connectionTimeoutMs?: number;
  readonly queryTimeoutMs?: number;
  readonly statementTimeoutMs?: number;
  readonly allowUnverifiedTls?: boolean;
}

// HTTP 요청이 연결을 오래 붙잡지 않게 앱 풀의 문장 하나를 이 시간에서 끊는다
const APP_STATEMENT_TIMEOUT_MS = 15_000;

// TimeZone을 UTC로 고정해 now()·timestamp 비교가 서버 TZ에 흔들리지 않게 한다.
// 트랜잭션 모드 풀러(PgBouncer·RDS Proxy)는 시작 옵션을 넘기지 않으므로 그때 DB·역할 기본값으로 옮긴다.
function sessionOptions(statementTimeoutMs: number): string {
  return [
    "-c TimeZone=UTC",
    `-c statement_timeout=${statementTimeoutMs}`,
    "-c lock_timeout=5000",
    "-c idle_in_transaction_session_timeout=60000",
  ].join(" ");
}

/**
 * sslmode는 URL에서 떼어 ssl 옵션으로 옮긴다. pg는 URL 값이 ssl 옵션을 덮어쓰기 때문이다.
 * 인증서는 이미지의 NODE_EXTRA_CA_CERTS(RDS CA 묶음)로 검증한다.
 */
export function createPostgresPoolConfig(
  databaseUrl: string,
  options: PostgresPoolOptions = {},
): PoolConfig {
  const url = new URL(databaseUrl);
  const sslMode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  const usesTls = sslMode != null && sslMode !== "disable";
  return {
    connectionString: url.toString(),
    application_name: options.applicationName ?? "aido-api",
    options: sessionOptions(options.statementTimeoutMs ?? APP_STATEMENT_TIMEOUT_MS),
    ...(usesTls && { ssl: { rejectUnauthorized: options.allowUnverifiedTls !== true } }),
    ...(options.max != null && { max: options.max }),
    ...(options.idleTimeoutMs != null && { idleTimeoutMillis: options.idleTimeoutMs }),
    ...(options.connectionTimeoutMs != null && {
      connectionTimeoutMillis: options.connectionTimeoutMs,
    }),
    ...(options.queryTimeoutMs != null && { query_timeout: options.queryTimeoutMs }),
  };
}

type ConnectCallback = Parameters<Pool["connect"]>[0];
const MICROSECONDS_PER_MILLISECOND = 1000;

function takeDurationStats(duration: RecordableHistogram) {
  const stats = {
    count: duration.count,
    p95Ms: duration.count > 0 ? duration.percentile(95) / MICROSECONDS_PER_MILLISECOND : null,
    p99Ms: duration.count > 0 ? duration.percentile(99) / MICROSECONDS_PER_MILLISECOND : null,
    maxMs: duration.count > 0 ? duration.max / MICROSECONDS_PER_MILLISECOND : null,
  };
  duration.reset();
  return stats;
}

export class ObservedPostgresPool extends Pool {
  readonly #durationUs = createHistogram({ figures: 2 });
  readonly #queuedDurationUs = createHistogram({ figures: 2 });
  #failedCount = 0;
  #waitTimeoutCount = 0;
  #connectionTimeoutCount = 0;
  #peakWaitingCount = 0;

  // pg-pool의 query는 콜백으로, Drizzle 트랜잭션은 Promise로 연결을 빌린다.
  override connect(): Promise<PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const startedAtMs = performance.now();
    const waiting = this.ending ? 0 : this.#waitingBeyondCapacity(1);
    this.#peakWaitingCount = Math.max(this.#peakWaitingCount, waiting);
    if (callback != null) {
      super.connect((error, client, release) => {
        this.#recordAcquisition(startedAtMs, waiting, error);
        callback(error, client, release);
      });
      return;
    }
    return super.connect().then(
      (client) => {
        this.#recordAcquisition(startedAtMs, waiting);
        return client;
      },
      (error: unknown) => {
        this.#recordAcquisition(startedAtMs, waiting, error);
        throw error;
      },
    );
  }

  takeAcquisitionStats() {
    const stats = {
      ...takeDurationStats(this.#durationUs),
      queued: takeDurationStats(this.#queuedDurationUs),
      failedCount: this.#failedCount,
      waitTimeoutCount: this.#waitTimeoutCount,
      connectionTimeoutCount: this.#connectionTimeoutCount,
      peakWaitingCount: this.#peakWaitingCount,
    };
    this.#failedCount = 0;
    this.#waitTimeoutCount = 0;
    this.#connectionTimeoutCount = 0;
    this.#peakWaitingCount = this.#waitingBeyondCapacity(0);
    return stats;
  }

  // pg-pool은 다음 tick에 건넬 유휴 연결까지 waitingCount에 잠시 포함한다.
  #waitingBeyondCapacity(incoming: number): number {
    const available = this.idleCount + (this.options.max - this.totalCount);
    return Math.max(0, this.waitingCount + incoming - available);
  }

  #recordAcquisition(startedAtMs: number, waiting: number, error?: unknown): void {
    const elapsedMs = performance.now() - startedAtMs;
    const elapsedUs = Math.max(1, Math.round(elapsedMs * MICROSECONDS_PER_MILLISECOND));
    this.#durationUs.record(elapsedUs);
    if (waiting > 0) {
      this.#queuedDurationUs.record(elapsedUs);
    }
    if (error == null) {
      return;
    }
    this.#failedCount++;
    const message = error instanceof Error ? error.message : null;
    if (message === POOL_TIMEOUT_MESSAGE) {
      this.#waitTimeoutCount++;
    } else if (message === CONNECTION_TIMEOUT_MESSAGE) {
      this.#connectionTimeoutCount++;
    }
  }
}

export function createPostgresPool(
  database: ConfigType<typeof databaseConfig>,
): ObservedPostgresPool {
  const { url, poolMax, ...options } = database;
  const pool = new ObservedPostgresPool(
    createPostgresPoolConfig(url, { max: poolMax, ...options }),
  );
  const logger = new Logger("PostgresPool");
  // 유휴 연결이 끊기면 pg-pool이 그 연결을 빼고 error를 낸다. 듣는 쪽이 없으면 프로세스가 죽는다
  pool.on("error", (error) => {
    logger.warn({
      event: PlatformLogEvent.DATABASE_IDLE_CONNECTION_FAILED,
      kind: classifyDatabaseError(error),
      sqlState: databaseSqlState(error) ?? "none",
    });
  });
  return pool;
}
