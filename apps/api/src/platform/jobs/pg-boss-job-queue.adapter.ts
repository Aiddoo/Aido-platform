import { TransactionHost } from "@nestjs-cls/transactional";
import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { chunk } from "es-toolkit";
import { type Db, fromDrizzle, type JobResult, type JobWithMetadata } from "pg-boss";

import { jobConfig, type JobQueueRuntimeConfig } from "#api/platform/config/job.config";
import type { Database } from "#api/platform/database/database.client";
import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";
import { withJobScope } from "#api/platform/observability/sentry-scope";
import {
  JobQueuePort,
  JOB_POLLING_SECONDS,
  resolveBacklogWarningSize,
  type EnqueueManyJob,
  type EnqueueOptions,
  type JobBatchFailures,
  type JobEnvelope,
  type JobQueueHealth,
  type QueueDefinition,
} from "#api/shared/application/ports/job-queue.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";
import { instantFromDate } from "#api/shared/domain/time/instant";

import { JobQueueRegistry } from "./job-queue.registry.js";
import {
  INVALID_JOB_PAYLOAD_ERROR_TYPE,
  jobKindOf,
  queueBackloggedAlert,
  reportFailedJobAttempt,
} from "./jobs.alerts.js";
import {
  PG_BOSS_CLIENT,
  type PgBossClient,
  type PgBossQueueCounts,
  readJobPoolStats,
} from "./pg-boss-client.js";
import { PgBossErrorLogSampler } from "./pg-boss-error-log-sampler.js";
import { deterministicJobId, toPgBossJobOptions } from "./pg-boss-job-options.js";
import {
  type JobSettler,
  settleBatchFailures,
  settleEachJob,
  settleWholeBatch,
} from "./pg-boss-job-settlers.js";
import { PgBossQueueProvisioner } from "./pg-boss-queue-provisioner.js";

// fromDrizzle은 UUID 배열을 개별 바인딩으로 펼친다. 대량 삭제도 PostgreSQL의 매개변수 상한(65,535개) 안에 둔다.
const DELETE_JOB_BATCH_SIZE = 10_000;

interface JobTransactionSource {
  // oxlint-disable-next-line aido/no-abbreviation -- @nestjs-cls/transactional TransactionHost.tx 속성 이름을 따른다
  readonly tx: Database;
}

function queueHealth(queue?: PgBossQueueCounts): JobQueueHealth["queues"][string] {
  return {
    waiting: queue?.queuedCount ?? 0,
    ready: queue?.readyCount ?? 0,
    deferred: queue?.deferredCount ?? 0,
    blocked: queue?.blockedCount ?? 0,
    active: queue?.activeCount ?? 0,
    failed: queue?.failedCount ?? 0,
    oldestAgeSeconds: queue != null && queue.readyCount > 0 ? queue.readyOldestSeconds : null,
  };
}

@Injectable()
export class PgBossJobQueueAdapter extends JobQueuePort {
  readonly #logger = new Logger(PgBossJobQueueAdapter.name);
  readonly #runtimeErrorLog = new PgBossErrorLogSampler(this.#logger);
  readonly #boss: PgBossClient;
  readonly #transactionHost: JobTransactionSource;
  readonly #registry: JobQueueRegistry;
  readonly #config: JobQueueRuntimeConfig;
  readonly #queues: PgBossQueueProvisioner;
  readonly #alerts: OperationalAlertPort | null;
  #jobDatabase: Db | null = null;
  #workerSlots = 0;

  constructor(
    @Inject(PG_BOSS_CLIENT) boss: PgBossClient,
    @Inject(TransactionHost) transactionHost: JobTransactionSource,
    registry: JobQueueRegistry,
    @Inject(jobConfig.KEY)
    config: JobQueueRuntimeConfig,
    // 경보 모듈 없이 직접 조립하는 integration 테스트는 마지막 실패를 로그로만 남긴다
    @Optional() alerts?: OperationalAlertPort,
  ) {
    super();
    this.#boss = boss;
    this.#transactionHost = transactionHost;
    this.#registry = registry;
    this.#config = config;
    this.#queues = new PgBossQueueProvisioner(boss);
    this.#alerts = alerts ?? null;
    this.#boss.on("error", (error) => {
      this.#runtimeErrorLog.error(error);
    });
    // pg-boss 유지보수(supervise)가 큐마다 대기 수를 잴 때 정의의 경고 기준을 넘으면 warning을 낸다
    this.#boss.on("warning", (warning) => {
      const alert = queueBackloggedAlert(warning.data);
      if (alert != null) {
        this.#alerts?.raise(alert);
      }
    });
  }

  async start(): Promise<void> {
    await this.#boss.start();
    // 지연 시작 client의 getDb는 풀을 열 수 있어 표본을 읽는 쪽에서는 부르지 않는다.
    this.#jobDatabase = await this.#boss.getDb();
  }

  async stop(): Promise<void> {
    try {
      await this.#boss.stop({
        graceful: true,
        timeout: this.#config.shutdownTimeoutMs,
        close: true,
      });
    } finally {
      this.#jobDatabase = null;
      this.#workerSlots = 0;
    }
  }

  takePoolStats() {
    const pool = readJobPoolStats(this.#jobDatabase);
    const timeouts = this.#runtimeErrorLog.takeTimeoutCounts();
    return pool == null ? null : { ...pool, workerSlots: this.#workerSlots, ...timeouts };
  }

  async enqueue<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    payload: TPayload,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    await this.#ensure(queue);
    return this.#boss.send(queue.name, payload, {
      ...toPgBossJobOptions(queue, options),
      ...(options.priority != null && { priority: options.priority }),
      ...(options.group != null && { group: { id: options.group } }),
      db: fromDrizzle(this.#transactionHost.tx, sql),
    });
  }

  async enqueueMany<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    jobs: readonly EnqueueManyJob<TPayload>[],
  ): Promise<void> {
    if (jobs.length === 0) {
      return;
    }
    await this.#ensure(queue);
    // 활성 CLS 트랜잭션에서 한 INSERT로 쓰고, 결정적 id 충돌은 enqueue와 같이 무시된다
    await this.#boss.insert(
      queue.name,
      jobs.map((job) => ({
        ...toPgBossJobOptions(queue, job),
        ...(job.priority != null && { priority: job.priority }),
        data: job.payload,
      })),
      { db: fromDrizzle(this.#transactionHost.tx, sql) },
    );
  }

  async findPayload<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    idempotencyKey: string,
  ): Promise<TPayload | null> {
    await this.#ensure(queue);
    const [job] = await this.#boss.findJobs(queue.name, {
      id: deterministicJobId(queue.name, idempotencyKey),
      limit: 1,
      db: fromDrizzle(this.#transactionHost.tx, sql),
    });
    if (job == null) {
      return null;
    }
    const payload = queue.payloadSchema.safeParse(job.data);
    return payload.success ? payload.data : null;
  }

  async cancel(queue: QueueDefinition<object>, idempotencyKeys: readonly string[]): Promise<void> {
    if (idempotencyKeys.length === 0) {
      return;
    }
    await this.#ensure(queue);
    // pg-boss cancel은 행을 cancelled로 남겨 같은 결정적 id의 재등록이 ON CONFLICT로 무시된다.
    // 지우면 상태와 상관없이 id가 비어 재예약이 산다. 끝난 행은 보존 기록일 뿐이라 잃어도 된다.
    const database = fromDrizzle(this.#transactionHost.tx, sql);
    for (const keys of chunk(idempotencyKeys, DELETE_JOB_BATCH_SIZE)) {
      const ids = keys.map((key) => deterministicJobId(queue.name, key));
      await this.#boss.deleteJob(queue.name, ids, { db: database });
    }
  }

  async work<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<void>,
  ): Promise<void> {
    await this.#work(queue, (accepted, reportFailure) =>
      queue.worker.isolateJobFailures === true
        ? settleEachJob(accepted, handler, reportFailure)
        : settleWholeBatch(accepted, handler, reportFailure),
    );
  }

  async workBatch<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    handler: (jobs: readonly JobEnvelope<TPayload>[]) => Promise<JobBatchFailures>,
  ): Promise<void> {
    await this.#work(queue, (accepted, reportFailure) =>
      settleBatchFailures(accepted, handler, reportFailure),
    );
  }

  async registerSchedules(queue: QueueDefinition<object>): Promise<void> {
    if (!this.#config.workerEnabled) {
      this.#registry.register(queue);
      return;
    }
    await this.#ensure(queue);
    for (const schedule of queue.schedules ?? []) {
      const {
        singletonKey: _idempotencyKey,
        id: _jobId,
        ...persistedOptions
      } = toPgBossJobOptions(queue, {});
      await this.#boss.schedule(queue.name, schedule.cron, schedule.payload, {
        ...persistedOptions,
        key: schedule.key,
        tz: schedule.timezone,
        missed: schedule.missed,
      });
    }
  }

  async health(): Promise<JobQueueHealth> {
    const queueNames = this.#registry.queueNames();
    if (queueNames.length === 0) {
      return { backend: "postgres", degraded: false, pool: null, queues: {} };
    }
    try {
      const queues = await this.#boss.getQueues([...queueNames]);
      const byName = new Map(queues.map((queue) => [queue.name, queue]));
      return {
        backend: "postgres",
        degraded: false,
        pool: readJobPoolStats(await this.#boss.getDb()),
        queues: Object.fromEntries(queueNames.map((name) => [name, queueHealth(byName.get(name))])),
      };
    } catch (error) {
      this.#logger.error({
        event: PlatformLogEvent.JOB_HEALTH_CHECK_FAILED,
        backend: "postgres",
        errorType: toErrorType(error),
      });
      return {
        backend: "postgres",
        degraded: true,
        reason: "job_runtime_unavailable",
        pool: null,
        queues: Object.fromEntries(queueNames.map((name) => [name, queueHealth()])),
      };
    }
  }

  async #work<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    settle: JobSettler<TPayload>,
  ): Promise<void> {
    if (!this.#config.workerEnabled) {
      // health가 보는 큐 목록에는 남긴다
      this.#registry.register(queue);
      return;
    }
    await this.#ensure(queue);
    const { worker } = queue;
    await this.#boss.work(
      queue.name,
      {
        includeMetadata: true,
        // 묶음 안의 잘못된 payload 하나가 나머지 작업까지 재시도시키지 않게 작업별로 결과를 돌려준다
        perJobResults: true,
        localConcurrency: worker.localConcurrency,
        pollingIntervalSeconds: worker.pollingIntervalSeconds,
        // LISTEN이 살아 있을 때만 느린 안전 폴링을 쓴다. 신호가 끊기면 pg-boss가 원래 주기로 돌아간다.
        ...(worker.wakeOnEnqueue && {
          notifyPollingIntervalSeconds: Math.max(
            worker.pollingIntervalSeconds,
            JOB_POLLING_SECONDS.SCHEDULED,
          ),
        }),
        ...(worker.batchSize != null && { batchSize: worker.batchSize }),
        ...(worker.burstWhenBatchFull != null && {
          burstWhenBatchFull: worker.burstWhenBatchFull,
        }),
        ...(worker.minPriority != null && { minPriority: worker.minPriority }),
        ...(worker.maxPriority != null && { maxPriority: worker.maxPriority }),
      },
      async (jobs) => this.#handle(queue, jobs, settle),
    );
    this.#workerSlots += worker.localConcurrency;
  }

  async #handle<TPayload extends object>(
    queue: QueueDefinition<TPayload>,
    jobs: readonly JobWithMetadata<object>[],
    settle: JobSettler<TPayload>,
  ): Promise<JobResult[]> {
    const accepted: JobEnvelope<TPayload>[] = [];
    const results: JobResult[] = [];
    for (const job of jobs) {
      const parsed = queue.payloadSchema.safeParse(job.data);
      if (!parsed.success) {
        // payload 값은 개인정보가 섞일 수 있어 잘못된 경로만 남긴다
        this.#logger.error({
          event: PlatformLogEvent.JOB_PAYLOAD_INVALID,
          queue: queue.name,
          jobId: job.id,
          paths: parsed.error.issues.map((issue) => issue.path.join(".")),
        });
        this.#reportFailure(queue, job, INVALID_JOB_PAYLOAD_ERROR_TYPE);
        results.push({ id: job.id, status: "failed", output: { reason: "invalid_payload" } });
        continue;
      }
      accepted.push({
        id: job.id,
        name: job.name,
        data: parsed.data,
        attempt: job.retryCount + 1,
        enqueuedAt: instantFromDate(job.createdOn),
        signal: job.signal,
      });
    }

    const [first] = accepted;
    if (first == null) {
      return results;
    }
    const jobsById = new Map(jobs.map((job) => [job.id, job]));
    const reportFailure = (envelope: JobEnvelope<TPayload>, error: unknown): void => {
      const job = jobsById.get(envelope.id);
      if (job != null) {
        this.#reportFailure(queue, job, toErrorType(error));
      }
    };
    const scope = {
      queue: queue.name,
      jobName: first.name,
      jobId: first.id,
      attempt: first.attempt,
      batchSize: accepted.length,
    };
    return [...results, ...(await withJobScope(scope, () => settle(accepted, reportFailure)))];
  }

  #reportFailure(
    queue: QueueDefinition<object>,
    job: JobWithMetadata<object>,
    errorType: string,
  ): void {
    reportFailedJobAttempt(
      {
        queue: queue.name,
        jobId: job.id,
        jobKind: jobKindOf(job.data),
        attempt: job.retryCount + 1,
        retryLimit: job.retryLimit,
        errorType,
      },
      { logger: this.#logger, alerts: this.#alerts },
    );
  }

  async #ensure(queue: QueueDefinition<object>): Promise<void> {
    this.#registry.register(queue);
    const { deadLetter } = queue;
    if (deadLetter != null) {
      await this.#queues.ensure(deadLetter.queue, { retry: deadLetter.jobPolicy });
    }
    await this.#queues.ensure(queue.name, {
      retry: queue.retry,
      backlogWarningSize: resolveBacklogWarningSize(queue),
      ...(queue.worker.wakeOnEnqueue && { notify: this.#config.listenNotifyEnabled }),
      ...(queue.singleActivePerKey === true && { singleActivePerKey: true }),
    });
  }
}
