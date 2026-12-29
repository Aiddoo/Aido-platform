import { type ELDHistogram, monitorEventLoopDelay } from "node:perf_hooks";
import { getHeapStatistics } from "node:v8";

import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Pool } from "pg";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { type Database, DRIZZLE } from "#api/platform/database/database.client";
import { ObservedPostgresPool } from "#api/platform/database/postgres-pool";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import type { AlertDefinition } from "#api/shared/application/alerts/define-alerts";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";

import { PlatformLogEvent } from "../logging/platform.log-events.js";
import {
  evaluateRuntimeSample,
  newlyBreached,
  type PoolStats,
  RUNTIME_STATS_INTERVAL_MS,
  type RuntimeBreachKind,
  type RuntimeSample,
} from "./runtime-stats.js";
import { RuntimeAlerts } from "./runtime.alerts.js";

const NANOSECONDS_PER_MILLISECOND = 1_000_000;

const BREACH_ALERTS = {
  "pool-waiting": RuntimeAlerts.POOL_WAITING_SUSTAINED,
  "event-loop-delay": RuntimeAlerts.EVENT_LOOP_DELAY_HIGH,
  "heap-usage": RuntimeAlerts.HEAP_USAGE_HIGH,
} satisfies Record<RuntimeBreachKind, AlertDefinition>;

/**
 * 60초마다 이벤트 루프 지연 p99·힙·RSS·DB 풀·캐시 적중 상태를 재서 `/health` 상세에 싣고 기준을 넘으면 경보한다.
 * 기준을 넘은 상태가 이어지는 동안은 처음 넘은 표본에서만 경보해 같은 상황이 분마다 쌓이지 않는다.
 * 타이머와 지연 측정기는 모듈 시작·종료에서 만들고 해제한다.
 */
@Injectable()
export class RuntimeStatsSampler implements OnModuleInit, OnModuleDestroy {
  readonly #logger = new Logger(RuntimeStatsSampler.name);
  readonly #pool: Pool | null;
  readonly #jobs: Pick<PgBossJobQueueAdapter, "takePoolStats"> | null;
  readonly #alerts: OperationalAlertPort;
  readonly #cache: Pick<CacheStorePort, "getStats">;
  #histogram: ELDHistogram | null = null;
  #timer: NodeJS.Timeout | null = null;
  #latest: RuntimeSample | null = null;
  #poolWaitingSinceMs: number | null = null;
  #breached: ReadonlySet<RuntimeBreachKind> = new Set();

  constructor(
    @Inject(DRIZZLE) database: Database,
    alerts: OperationalAlertPort,
    cache: CacheStorePort,
    jobs: JobQueuePort,
  ) {
    // 테스트가 DRIZZLE을 다른 client로 바꾸면 풀 수치는 비운다
    this.#pool = database.$client instanceof Pool ? database.$client : null;
    this.#jobs = jobs instanceof PgBossJobQueueAdapter ? jobs : null;
    this.#alerts = alerts;
    this.#cache = cache;
  }

  onModuleInit(): void {
    if (this.#timer != null) {
      return;
    }
    this.#histogram = monitorEventLoopDelay();
    this.#histogram.enable();
    this.#timer = setInterval(() => this.sample(), RUNTIME_STATS_INTERVAL_MS);
    this.#timer.unref();
  }

  onModuleDestroy(): void {
    if (this.#timer != null) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
    this.#histogram?.disable();
    this.#histogram = null;
  }

  /** 마지막 표본. 시작 뒤 첫 주기 전이면 null이다. */
  latest(): RuntimeSample | null {
    return this.#latest;
  }

  sample(): void {
    try {
      const memory = process.memoryUsage();
      const current = this.#measure(memory);
      const { breaches, poolWaitingSinceMs } = evaluateRuntimeSample(current, {
        poolWaitingSinceMs: this.#poolWaitingSinceMs,
      });
      this.#latest = current;
      this.#poolWaitingSinceMs = poolWaitingSinceMs;
      // 공용 LRU 한도(CACHE_MAX_ITEMS)가 모자란지 적중률·키 수 추이로 본다
      this.#logger.log({ event: PlatformLogEvent.RUNTIME_STATS_CACHE_SAMPLED, ...current.cache });
      for (const breach of newlyBreached(this.#breached, breaches)) {
        this.#alerts.raise({ ...BREACH_ALERTS[breach.kind], details: breach.details });
      }
      this.#breached = new Set(breaches.map((breach) => breach.kind));
      this.#logResources(current, memory);
    } catch (error) {
      this.#logger.warn({
        event: PlatformLogEvent.RUNTIME_STATS_SAMPLE_FAILED,
        errorType: toErrorType(error),
      });
    }
  }

  #logResources(current: RuntimeSample, memory: NodeJS.MemoryUsage): void {
    const pool = this.#pool;
    const jobPool = this.#jobs?.takePoolStats() ?? null;
    this.#logger.log({
      event: PlatformLogEvent.RUNTIME_STATS_RESOURCES_SAMPLED,
      pool: current.pool,
      poolMax: pool?.options.max ?? null,
      acquisitions: pool instanceof ObservedPostgresPool ? pool.takeAcquisitionStats() : null,
      jobPool,
      eventLoopDelayP99Ms: current.eventLoopDelayP99Ms,
      heapUsedBytes: current.heapUsedBytes,
      heapLimitBytes: current.heapLimitBytes,
      rssBytes: current.rssBytes,
      externalBytes: memory.external,
      arrayBuffersBytes: memory.arrayBuffers,
    });
  }

  #measure(memory: NodeJS.MemoryUsage): RuntimeSample {
    const histogram = this.#histogram;
    const eventLoopDelayP99Ms =
      histogram == null ? 0 : histogram.percentile(99) / NANOSECONDS_PER_MILLISECOND;
    histogram?.reset();
    return {
      sampledAtMs: Date.now(),
      eventLoopDelayP99Ms,
      heapUsedBytes: memory.heapUsed,
      heapLimitBytes: getHeapStatistics().heap_size_limit,
      rssBytes: memory.rss,
      pool: this.#poolStats(),
      cache: this.#cache.getStats(),
    };
  }

  #poolStats(): PoolStats | null {
    const pool = this.#pool;
    return pool == null
      ? null
      : { totalCount: pool.totalCount, idleCount: pool.idleCount, waitingCount: pool.waitingCount };
  }
}
