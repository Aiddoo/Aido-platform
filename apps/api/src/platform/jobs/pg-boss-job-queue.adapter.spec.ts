import type {
  Db,
  FindJobsOptions,
  InsertOptions,
  JobInsert,
  JobWithMetadata,
  PreviewScheduleOptions,
  Schedule,
  ScheduleOptions,
  SendOptions,
  StopOptions,
  UpdateQueueOptions,
  Warning,
  WorkOptions,
} from "pg-boss";
import { vi } from "vitest";
import { z } from "zod";

import { currentJobSignal } from "#api/shared/application/job-cancellation";
import {
  defineQueue,
  JOB_BACKLOG_WARNING_SIZE,
} from "#api/shared/application/ports/job-queue.port";
import { createFakeDatabase, type ExecutedStatement } from "#test/doubles/platform/fake-database";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";

import { JobQueueRegistry } from "./job-queue.registry.js";
import { QueueAlerts } from "./jobs.alerts.js";
import {
  LazyPgBossClient,
  type PgBossClient,
  type PgBossListener,
  type PgBossQueueCounts,
  type PgBossQueueOptions,
} from "./pg-boss-client.js";
import { deterministicJobId } from "./pg-boss-job-options.js";
import { PgBossJobQueueAdapter } from "./pg-boss-job-queue.adapter.js";

const QUEUE = "document-generation";
const DEAD_LETTER_QUEUE = "document-generation-dead-letter";

const DEAD_LETTER_JOB_POLICY = {
  retryLimit: 2,
  retryDelaySeconds: 5,
  retryBackoff: true,
  expireInSeconds: 600,
  retentionSeconds: 14 * 24 * 60 * 60,
  deleteAfterSeconds: 7 * 24 * 60 * 60,
} as const;

// pg-boss 큐 옵션 이름으로 옮긴 DEAD_LETTER_JOB_POLICY
const PG_BOSS_POLICY = {
  retryLimit: 2,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 600,
  retentionSeconds: 1_209_600,
  deleteAfterSeconds: 604_800,
} as const;

// 2초 폴링 정의의 큐 옵션. DLQ를 원래 큐 쪽에서 만들 때는 경고 기준을 싣지 않는다
const PG_BOSS_QUEUE_OPTIONS = {
  ...PG_BOSS_POLICY,
  warningQueueSize: JOB_BACKLOG_WARNING_SIZE.INTERACTIVE,
} as const;

const START_AFTER = Temporal.Instant.from("2026-07-22T12:00:00.000Z");
const documentSchema = z.object({ documentId: z.number() });

const DOCUMENT_QUEUE = defineQueue({
  name: QUEUE,
  payloadSchema: documentSchema,
  retry: DEAD_LETTER_JOB_POLICY,
  deadLetter: { queue: DEAD_LETTER_QUEUE, jobPolicy: DEAD_LETTER_JOB_POLICY },
  worker: { localConcurrency: 2, pollingIntervalSeconds: 2 },
});

const DEAD_LETTER_DEFINITION = defineQueue({
  name: DEAD_LETTER_QUEUE,
  payloadSchema: documentSchema,
  retry: DEAD_LETTER_JOB_POLICY,
  worker: { localConcurrency: 1, pollingIntervalSeconds: 2 },
});

class FakePgBossClient implements PgBossClient {
  readonly createdQueues: string[] = [];
  readonly createQueueCalls: Array<{
    readonly name: string;
    readonly options?: PgBossQueueOptions;
  }> = [];
  readonly updateQueueCalls: Array<{
    readonly name: string;
    readonly options: UpdateQueueOptions;
  }> = [];
  readonly sendCalls: Array<{
    name: string;
    data: object;
    options: SendOptions;
  }> = [];
  readonly insertCalls: Array<{ name: string; jobs: JobInsert[]; options: InsertOptions }> = [];
  readonly scheduleCalls: Array<{
    name: string;
    cron: string;
    data: object;
    options: ScheduleOptions;
  }> = [];
  readonly deleteCalls: Array<{
    name: string;
    ids: string[];
    options?: { db?: Db };
  }> = [];
  readonly stopCalls: StopOptions[] = [];
  readonly handlers = new Map<string, (jobs: JobWithMetadata<object>[]) => Promise<unknown>>();
  readonly listeners: PgBossListener[] = [];
  readonly storedJobs: JobWithMetadata<object>[] = [];
  queues: PgBossQueueCounts[] = [];
  deleteError?: Error;
  updateQueueError?: Error;

  async start(): Promise<unknown> {
    return this;
  }

  async stop(options?: StopOptions): Promise<void> {
    this.stopCalls.push(options ?? {});
  }

  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "warning", listener: (warning: Warning) => void): unknown;
  on(...registration: PgBossListener): unknown {
    this.listeners.push(registration);
    return this;
  }

  off(event: "error", listener: (error: Error) => void): unknown;
  off(event: "warning", listener: (warning: Warning) => void): unknown;
  off(...registration: PgBossListener): unknown {
    const index = this.listeners.findIndex(
      ([event, listener]) => event === registration[0] && listener === registration[1],
    );
    if (index >= 0) {
      this.listeners.splice(index, 1);
    }
    return this;
  }

  emitWarning(warning: Warning): void {
    for (const registration of this.listeners) {
      if (registration[0] === "warning") {
        registration[1](warning);
      }
    }
  }

  emitError(error: Error): void {
    for (const registration of this.listeners) {
      if (registration[0] === "error") {
        registration[1](error);
      }
    }
  }

  async createQueue(name: string, options?: PgBossQueueOptions): Promise<void> {
    this.createdQueues.push(name);
    this.createQueueCalls.push({ name, options });
  }

  async updateQueue(name: string, options: UpdateQueueOptions): Promise<void> {
    this.updateQueueCalls.push({ name, options });
    if (this.updateQueueError) {
      throw this.updateQueueError;
    }
  }

  async send(name: string, data: object, options: SendOptions): Promise<string | null> {
    this.sendCalls.push({ name, data, options });
    return "job-1";
  }

  async insert(name: string, jobs: JobInsert[], options: InsertOptions): Promise<string[] | null> {
    this.insertCalls.push({ name, jobs, options });
    return null;
  }

  async schedule(
    name: string,
    cron: string,
    data: object,
    options: ScheduleOptions,
  ): Promise<void> {
    this.scheduleCalls.push({ name, cron, data, options });
  }

  async unschedule(_name: string, _key?: string): Promise<void> {}

  async deleteJob(name: string, ids: string[], options?: { db?: Db }): Promise<unknown> {
    if (this.deleteError) {
      throw this.deleteError;
    }
    this.deleteCalls.push({ name, ids, options });
    return { jobs: ids, requested: ids.length, affected: ids.length };
  }

  async findJobs(name: string, options: FindJobsOptions): Promise<JobWithMetadata<object>[]> {
    return this.storedJobs.filter((stored) => stored.name === name && stored.id === options.id);
  }

  async work(
    name: string,
    _options: WorkOptions & { includeMetadata: true },
    handler: (jobs: JobWithMetadata<object>[]) => Promise<unknown>,
  ): Promise<string> {
    this.handlers.set(name, handler);
    return `worker:${name}`;
  }

  async getQueues(_names?: string[]): Promise<PgBossQueueCounts[]> {
    return this.queues;
  }

  async getSchedules(): Promise<Schedule[]> {
    return [];
  }

  previewSchedule(_cron: string, _options: PreviewScheduleOptions): Date[] {
    return [];
  }

  getDb(): Db {
    return {
      executeSql: async () => ({ rows: [] }),
      poolCounts: () => ({ max: 3, total: 3, idle: 0, waiting: 2 }),
    };
  }
}

function job(overrides: Partial<JobWithMetadata<object>> = {}): JobWithMetadata<object> {
  const createdOn = new Date("2026-07-22T11:59:00.000Z");
  return {
    id: "job-1",
    name: QUEUE,
    data: { documentId: 42 },
    expireInSeconds: 900,
    heartbeatSeconds: null,
    retryCount: 1,
    signal: new AbortController().signal,
    priority: 0,
    state: "created",
    retryLimit: 2,
    retryDelay: 0,
    retryBackoff: false,
    startAfter: createdOn,
    startedOn: createdOn,
    singletonKey: null,
    singletonOn: null,
    deleteAfterSeconds: 0,
    createdOn,
    completedOn: null,
    keepUntil: createdOn,
    policy: "standard",
    heartbeatOn: null,
    blocked: false,
    blocking: false,
    pendingDependencies: 0,
    deadLetter: "",
    output: {},
    sourceName: null,
    sourceId: null,
    sourceCreatedOn: null,
    sourceRetryCount: null,
    sourceOutput: null,
    sourceRootId: null,
    ...overrides,
  };
}

describe("PgBossJobQueueAdapter — PostgreSQL 영속 큐", () => {
  let boss: FakePgBossClient;
  let statements: ExecutedStatement[];
  let registry: JobQueueRegistry;
  let jobQueue: PgBossJobQueueAdapter;

  beforeEach(() => {
    boss = new FakePgBossClient();
    const fake = createFakeDatabase();
    statements = fake.statements;
    registry = new JobQueueRegistry();
    jobQueue = new PgBossJobQueueAdapter(
      boss,
      { tx: fake.database },
      registry,
      createJobQueueConfig({ shutdownTimeoutMs: 90_000 }),
    );
  });

  it("enqueue 옵션과 현재 CLS 트랜잭션을 pg-boss에 그대로 매핑한다", async () => {
    // When
    const enqueued = jobQueue.enqueue(
      DOCUMENT_QUEUE,
      { documentId: 42 },
      { idempotencyKey: "document:42", startAfter: START_AFTER },
    );

    // Then
    await expect(enqueued).resolves.toBe("job-1");
    expect(boss.createdQueues).toEqual([DEAD_LETTER_QUEUE, QUEUE]);
    expect(boss.createQueueCalls[0]).toEqual({
      name: DEAD_LETTER_QUEUE,
      options: PG_BOSS_POLICY,
    });
    expect(boss.updateQueueCalls).toEqual([
      { name: DEAD_LETTER_QUEUE, options: PG_BOSS_POLICY },
      { name: QUEUE, options: PG_BOSS_QUEUE_OPTIONS },
    ]);
    expect(boss.sendCalls).toHaveLength(1);
    expect(boss.sendCalls[0]).toMatchObject({
      name: QUEUE,
      data: { documentId: 42 },
      options: {
        id: "f987b5bb-6102-5d54-8212-2fe4b94ed26e",
        singletonKey: "document:42",
        startAfter: new Date("2026-07-22T12:00:00.000Z"),
        ...PG_BOSS_POLICY,
        deadLetter: DEAD_LETTER_QUEUE,
      },
    });

    await boss.sendCalls[0]?.options.db?.executeSql("SELECT $1::uuid AS id", [
      "00000000-0000-4000-8000-000000000001",
    ]);
    expect(statements).toHaveLength(1);
  });

  it("enqueueMany는 enqueue와 같은 작업 옵션으로 현재 CLS 트랜잭션에서 한 번에 insert한다", async () => {
    // When
    await jobQueue.enqueueMany(DOCUMENT_QUEUE, [
      { payload: { documentId: 42 }, idempotencyKey: "document:42", startAfter: START_AFTER },
      { payload: { documentId: 43 }, idempotencyKey: "document:43" },
    ]);

    // Then
    expect(boss.createdQueues).toEqual([DEAD_LETTER_QUEUE, QUEUE]);
    expect(boss.sendCalls).toHaveLength(0);
    expect(boss.insertCalls).toHaveLength(1);
    expect(boss.insertCalls[0]?.name).toBe(QUEUE);
    expect(boss.insertCalls[0]?.jobs).toEqual([
      expect.objectContaining({
        id: "f987b5bb-6102-5d54-8212-2fe4b94ed26e",
        singletonKey: "document:42",
        data: { documentId: 42 },
        retryLimit: 2,
        deadLetter: DEAD_LETTER_QUEUE,
      }),
      expect.objectContaining({ singletonKey: "document:43", data: { documentId: 43 } }),
    ]);

    await boss.insertCalls[0]?.options.db?.executeSql("SELECT $1::uuid AS id", [
      "00000000-0000-4000-8000-000000000001",
    ]);
    expect(statements).toHaveLength(1);
  });

  it("빈 enqueueMany는 큐와 작업을 쓰지 않는다", async () => {
    // When
    await jobQueue.enqueueMany(DOCUMENT_QUEUE, []);

    // Then
    expect(boss.createdQueues).toEqual([]);
    expect(boss.insertCalls).toEqual([]);
  });

  it("같은 큐의 정책 갱신이 실패하면 다음 요청은 생성한 큐를 재사용하고 갱신만 재시도한다", async () => {
    // Given
    boss.updateQueueError = new Error("queue temporarily unavailable");
    const enqueue = (documentId: number) =>
      jobQueue.enqueue(
        DOCUMENT_QUEUE,
        { documentId },
        { idempotencyKey: `document:${documentId}` },
      );

    // When
    const first = await Promise.allSettled([enqueue(1), enqueue(2)]);
    delete boss.updateQueueError;
    await Promise.all([enqueue(1), enqueue(2)]);

    // Then
    expect(first.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(boss.createdQueues).toEqual([DEAD_LETTER_QUEUE, QUEUE]);
    expect(boss.updateQueueCalls.map(({ name }) => name)).toEqual([
      DEAD_LETTER_QUEUE,
      DEAD_LETTER_QUEUE,
      QUEUE,
    ]);
    expect(boss.sendCalls).toHaveLength(2);
  });

  it("DLQ worker가 enqueue보다 먼저 등록돼도 DLQ를 한 번만 만들고 원래 큐 쪽은 경고 기준을 덮지 않는다", async () => {
    // Given
    await jobQueue.work(DEAD_LETTER_DEFINITION, vi.fn().mockResolvedValue(undefined));

    // When
    await jobQueue.enqueue(DOCUMENT_QUEUE, { documentId: 42 }, { idempotencyKey: "document:42" });

    // Then
    expect(boss.createQueueCalls.filter(({ name }) => name === DEAD_LETTER_QUEUE)).toEqual([
      { name: DEAD_LETTER_QUEUE, options: PG_BOSS_QUEUE_OPTIONS },
    ]);
    expect(boss.updateQueueCalls.filter(({ name }) => name === DEAD_LETTER_QUEUE)).toEqual([
      { name: DEAD_LETTER_QUEUE, options: PG_BOSS_QUEUE_OPTIONS },
      { name: DEAD_LETTER_QUEUE, options: PG_BOSS_POLICY },
    ]);
  });

  it("pg-boss 큐 적체 warning은 큐별 경보로 올리고 다른 warning은 무시한다", async () => {
    // Given
    const alerts = new RecordingOperationalAlert();
    const alertingBoss = new FakePgBossClient();
    new PgBossJobQueueAdapter(
      alertingBoss,
      { tx: createFakeDatabase().database },
      new JobQueueRegistry(),
      createJobQueueConfig({ shutdownTimeoutMs: 90_000 }),
      alerts,
    );

    // When
    alertingBoss.emitWarning({
      message: "Warning: large queue backlog",
      data: { name: QUEUE, queuedCount: 1200, warningQueueSize: 1000, pinSeconds: 0.1 },
    });
    alertingBoss.emitWarning({
      message: "Warning: slow query",
      data: { elapsed: 31, sql: "SELECT 1", values: ["user@example.com"] },
    });

    // Then
    expect(alerts.alerts).toEqual([
      {
        ...QueueAlerts.BACKLOGGED,
        subject: QUEUE,
        tags: { queue: QUEUE },
        details: { queuedCount: 1200, threshold: 1000 },
      },
    ]);
  });

  it("경고 기준 없이 만든 큐(DLQ)의 적체 경보는 threshold를 0으로 싣지 않고 뺀다", async () => {
    // Given
    const alerts = new RecordingOperationalAlert();
    const alertingBoss = new FakePgBossClient();
    new PgBossJobQueueAdapter(
      alertingBoss,
      { tx: createFakeDatabase().database },
      new JobQueueRegistry(),
      createJobQueueConfig({ shutdownTimeoutMs: 90_000 }),
      alerts,
    );

    // When
    alertingBoss.emitWarning({
      message: "Warning: large queue backlog",
      data: { name: `${QUEUE}.dlq`, queuedCount: 10_001, warningQueueSize: null, pinSeconds: 0.1 },
    });

    // Then
    expect(alerts.alerts).toEqual([
      {
        ...QueueAlerts.BACKLOGGED,
        subject: `${QUEUE}.dlq`,
        tags: { queue: `${QUEUE}.dlq` },
        details: { queuedCount: 10_001 },
      },
    ]);
  });

  it("idempotencyKey를 결정적 pg-boss id와 singletonKey로 매핑한다", async () => {
    // When
    await jobQueue.enqueue(DOCUMENT_QUEUE, { documentId: 42 }, { idempotencyKey: "document_42" });

    // Then
    expect(boss.sendCalls[0]?.options).toMatchObject({
      id: "01d4ac50-5c6a-5317-bd4e-b1cf809b8f59",
      singletonKey: "document_42",
    });
  });

  it("key당 하나만 실행하는 큐는 singleton 정책으로 만들고 실행 key를 singletonKey에, 멱등 key를 결정적 id에 싣는다", async () => {
    // Given
    const queue = defineQueue({
      name: "single-active-queue",
      payloadSchema: z.object({ importId: z.string(), round: z.int() }),
      retry: DEAD_LETTER_JOB_POLICY,
      worker: { localConcurrency: 1, pollingIntervalSeconds: 2 },
      singleActivePerKey: true,
    });

    // When
    await jobQueue.enqueue(
      queue,
      { importId: "import-1", round: 1 },
      { idempotencyKey: "import:import-1:1", executionKey: "import-1" },
    );

    // Then
    expect(boss.createQueueCalls).toEqual([
      {
        name: "single-active-queue",
        options: expect.objectContaining({ policy: "singleton", retryLimit: 2 }),
      },
    ]);
    expect(boss.updateQueueCalls).toEqual([
      {
        name: "single-active-queue",
        options: expect.not.objectContaining({ policy: "singleton" }),
      },
    ]);
    expect(boss.sendCalls[0]?.options).toMatchObject({
      id: deterministicJobId("single-active-queue", "import:import-1:1"),
      singletonKey: "import-1",
    });
  });

  it("findPayload는 결정적 id로 읽고 schema에 맞는 payload만 돌려준다", async () => {
    // Given
    boss.storedJobs.push(
      job({ id: deterministicJobId(QUEUE, "document_42"), data: { documentId: 42 } }),
      job({ id: deterministicJobId(QUEUE, "document_broken"), data: { documentId: "42" } }),
    );

    // When
    const payloads = await Promise.all(
      ["document_42", "document_broken", "document_missing"].map((key) =>
        jobQueue.findPayload(DOCUMENT_QUEUE, key),
      ),
    );

    // Then
    expect(payloads).toEqual([{ documentId: 42 }, null, null]);
  });

  it("정의의 스케줄을 key로 upsert하고 작업 id·트랜잭션은 넘기지 않는다", async () => {
    // Given
    const queue = defineQueue({
      ...DOCUMENT_QUEUE,
      schedules: [
        {
          key: "weekly-document",
          cron: "0 1 * * 1",
          timezone: "Asia/Seoul",
          missed: "skip",
          payload: { documentId: 42 },
        },
      ],
    });

    // When
    await jobQueue.registerSchedules(queue);

    // Then
    expect(boss.scheduleCalls).toHaveLength(1);
    expect(boss.scheduleCalls[0]).toMatchObject({
      name: QUEUE,
      cron: "0 1 * * 1",
      data: { documentId: 42 },
      options: { key: "weekly-document", tz: "Asia/Seoul", missed: "skip" },
    });
    expect(boss.scheduleCalls[0]?.options).not.toHaveProperty("db");
    expect(boss.scheduleCalls[0]?.options).not.toHaveProperty("singletonKey");
    expect(boss.scheduleCalls[0]?.options).not.toHaveProperty("id");
  });

  it("worker 묶음을 schema로 parse한 vendor-neutral envelope로 변환한다", async () => {
    // Given
    const handler = vi.fn().mockResolvedValue(undefined);
    await jobQueue.work(DOCUMENT_QUEUE, handler);
    const worker = boss.handlers.get(QUEUE);
    const source = job();

    // When
    await worker?.([source]);

    // Then
    expect(handler).toHaveBeenCalledWith([
      {
        id: "job-1",
        name: QUEUE,
        data: { documentId: 42 },
        attempt: 2,
        enqueuedAt: Temporal.Instant.from("2026-07-22T11:59:00Z"),
        signal: source.signal,
      },
    ]);
  });

  it("단건 실행에서 원래 신호를 공유하고 중단 뒤 정상 반환해도 완료하지 않는다", async () => {
    // Given
    const controller = new AbortController();
    const source = job({ signal: controller.signal });
    let received: AbortSignal | undefined;
    let scoped: AbortSignal | undefined;
    await jobQueue.work(DOCUMENT_QUEUE, async ([entry]) => {
      received = entry?.signal;
      await Promise.resolve();
      scoped = currentJobSignal();
      controller.abort();
    });

    // When
    const results = await boss.handlers.get(QUEUE)?.([source]);

    // Then
    expect(received).toBe(controller.signal);
    expect(scoped).toBe(controller.signal);
    expect(currentJobSignal()).toBeUndefined();
    expect(results).toEqual([{ id: "job-1", status: "failed", output: { reason: "aborted" } }]);
  });

  it("개별 처리 중 취소된 다음 작업은 건너뛰고 살아 있는 작업만 완료한다", async () => {
    // Given
    const first = new AbortController();
    const next = new AbortController();
    const queue = defineQueue({
      ...DOCUMENT_QUEUE,
      worker: { ...DOCUMENT_QUEUE.worker, batchSize: 3, isolateJobFailures: true },
    });
    const signals: Array<AbortSignal | undefined> = [];
    await jobQueue.work(queue, async ([entry]) => {
      signals.push(currentJobSignal());
      if (entry?.id === "job-1") {
        next.abort();
      } else {
        first.abort();
      }
    });
    const last = job({ id: "job-3" });

    // When
    const results = await boss.handlers.get(QUEUE)?.([
      job({ signal: first.signal }),
      job({ id: "job-2", signal: next.signal }),
      last,
    ]);

    // Then
    expect(signals).toHaveLength(2);
    expect(signals[0]).toBe(first.signal);
    expect(signals[1]).toBe(last.signal);
    expect(results).toMatchObject([
      { id: "job-1", status: "failed" },
      { id: "job-2", status: "failed" },
      { id: "job-3", status: "completed" },
    ]);
  });

  it("묶음에서 취소된 작업과 handler 실패를 구별하고 나머지만 완료한다", async () => {
    // Given
    const controller = new AbortController();
    const failure = new Error("failed");
    const seen: string[] = [];
    await jobQueue.workBatch(DOCUMENT_QUEUE, async (jobs) => {
      seen.push(...jobs.map(({ id }) => id));
      controller.abort();
      return new Map([["job-3", failure]]);
    });

    // When
    const results = await boss.handlers.get(QUEUE)?.([
      job({ signal: AbortSignal.abort() }),
      job({ id: "job-2", signal: controller.signal }),
      job({ id: "job-3" }),
      job({ id: "job-4" }),
    ]);

    // Then
    expect(seen).toEqual(["job-2", "job-3", "job-4"]);
    expect(results).toEqual([
      { id: "job-1", status: "failed", output: { reason: "aborted" } },
      { id: "job-2", status: "failed", output: { reason: "aborted" } },
      { id: "job-3", status: "failed", output: failure },
      { id: "job-4", status: "completed" },
    ]);
  });

  it("cancel은 상태를 가리지 않고 결정적 id로 한 번에 지운다", async () => {
    // When
    await jobQueue.cancel(DOCUMENT_QUEUE, ["document:42", "document:43"]);

    // Then
    expect(boss.deleteCalls).toEqual([
      {
        name: QUEUE,
        ids: [deterministicJobId(QUEUE, "document:42"), deterministicJobId(QUEUE, "document:43")],
        options: { db: expect.anything() },
      },
    ]);
  });

  it("cancel은 key가 없으면 pg-boss를 부르지 않는다", async () => {
    // When
    await jobQueue.cancel(DOCUMENT_QUEUE, []);

    // Then
    expect(boss.deleteCalls).toHaveLength(0);
  });

  it("cancel은 pg-boss 오류를 그대로 전파한다", async () => {
    // Given
    boss.deleteError = new Error("postgres unavailable");

    // When
    const cancellation = jobQueue.cancel(DOCUMENT_QUEUE, ["document:42"]);

    // Then
    await expect(cancellation).rejects.toThrow("postgres unavailable");
  });

  it("worker를 끈 프로세스는 소비·스케줄을 등록하지 않고 작업 넣기와 health 큐 목록만 유지한다", async () => {
    // Given
    const apiOnly = new PgBossJobQueueAdapter(
      boss,
      { tx: createFakeDatabase().database },
      registry,
      createJobQueueConfig({ shutdownTimeoutMs: 90_000, workerEnabled: false }),
    );
    const scheduled = defineQueue({
      ...DOCUMENT_QUEUE,
      schedules: [
        {
          key: "weekly-document",
          cron: "0 1 * * 1",
          timezone: "Asia/Seoul",
          missed: "skip",
          payload: { documentId: 42 },
        },
      ],
    });

    // When
    await apiOnly.work(DOCUMENT_QUEUE, async () => {});
    await apiOnly.registerSchedules(scheduled);
    const enqueued = await apiOnly.enqueue(DOCUMENT_QUEUE, { documentId: 42 });

    // Then
    expect(boss.handlers.size).toBe(0);
    expect(boss.scheduleCalls).toEqual([]);
    expect(enqueued).toBe("job-1");
    expect(registry.queueNames()).toEqual(expect.arrayContaining([QUEUE, DEAD_LETTER_QUEUE]));
  });

  it("등록한 큐가 없으면 상태 조회만으로 지연 시작하는 풀을 열지 않는다", async () => {
    // Given
    const unopened = new LazyPgBossClient(() => {
      throw new Error("작업이 없는 서버에서 풀을 열었다");
    });
    const emptyQueue = new PgBossJobQueueAdapter(
      unopened,
      { tx: createFakeDatabase().database },
      registry,
      createJobQueueConfig({ shutdownTimeoutMs: 90_000, workerEnabled: false }),
    );

    // When
    const health = await emptyQueue.health();

    // Then
    expect(health).toEqual({ backend: "postgres", degraded: false, pool: null, queues: {} });
    expect(emptyQueue.takePoolStats()).toBeNull();
  });

  it("등록한 worker 동시성과 큐 풀 대기를 구분하고 로그가 생략된 대기 초과도 센다", async () => {
    // Given
    await jobQueue.start();
    await jobQueue.work(DOCUMENT_QUEUE, async () => {});
    boss.emitError(new Error("timeout exceeded when trying to connect"));
    boss.emitError({
      name: "Error",
      message: "timeout exceeded when trying to connect (Queue: test, Worker: 1)",
    });
    boss.emitError(new Error("Connection terminated due to connection timeout"));
    boss.emitError(new Error("Query read timeout"));

    // When
    const stats = jobQueue.takePoolStats();
    const next = jobQueue.takePoolStats();
    await jobQueue.stop();

    // Then
    expect(stats).toEqual({
      max: 3,
      totalCount: 3,
      idleCount: 0,
      waitingCount: 2,
      workerSlots: 2,
      reportedWaitTimeoutCount: 2,
      reportedConnectionTimeoutCount: 1,
    });
    expect(next).toMatchObject({
      reportedWaitTimeoutCount: 0,
      reportedConnectionTimeoutCount: 0,
      workerSlots: 2,
    });
    expect(jobQueue.takePoolStats()).toBeNull();
  });

  it("예약과 선행 작업 대기는 전체에만 포함하고 실행 가능한 작업의 대기 시간과 풀 대기를 구분한다", async () => {
    // Given
    registry.register(DOCUMENT_QUEUE);
    boss.queues = [
      {
        name: QUEUE,
        queuedCount: 8,
        readyCount: 2,
        deferredCount: 5,
        blockedCount: 1,
        readyOldestSeconds: 17,
        activeCount: 1,
        failedCount: 2,
      },
    ];

    // When
    const health = await jobQueue.health();

    // Then
    expect(health).toEqual({
      backend: "postgres",
      degraded: false,
      pool: { max: 3, totalCount: 3, idleCount: 0, waitingCount: 2 },
      queues: {
        [QUEUE]: {
          waiting: 8,
          ready: 2,
          deferred: 5,
          blocked: 1,
          active: 1,
          failed: 2,
          oldestAgeSeconds: 17,
        },
        [DEAD_LETTER_QUEUE]: {
          waiting: 0,
          ready: 0,
          deferred: 0,
          blocked: 0,
          active: 0,
          failed: 0,
          oldestAgeSeconds: null,
        },
      },
    });
  });

  it("상태 조회가 실패하면 throw하지 않고 degraded로 돌려준다", async () => {
    // Given
    registry.register(DOCUMENT_QUEUE);
    vi.spyOn(boss, "getQueues").mockRejectedValue(new Error("database unavailable"));

    // When
    const health = await jobQueue.health();

    // Then
    expect(health).toMatchObject({ degraded: true, reason: "job_runtime_unavailable" });
  });

  it("종료 시 worker 완료를 최대 90초 기다린다", async () => {
    // When
    await jobQueue.stop();

    // Then
    expect(boss.stopCalls).toEqual([{ graceful: true, timeout: 90_000, close: true }]);
  });
});

describe("LazyPgBossClient — backend 비선택 시 무초기화", () => {
  it("start 전에는 pg-boss 인스턴스와 연결을 생성하지 않는다", async () => {
    // Given
    const client = new FakePgBossClient();
    const load = vi.fn().mockResolvedValue(client);
    const lazyClient = new LazyPgBossClient(load);

    // When
    lazyClient.on("error", vi.fn());

    // Then
    expect(load).not.toHaveBeenCalled();

    await lazyClient.start();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("worker가 lifecycle hook보다 먼저 등록되어도 한 번만 초기화한다", async () => {
    // Given
    const client = new FakePgBossClient();
    const load = vi.fn().mockResolvedValue(client);
    const lazyClient = new LazyPgBossClient(load);

    // When
    await Promise.all([
      lazyClient.createQueue(QUEUE),
      lazyClient.work(QUEUE, { includeMetadata: true }, async () => undefined),
    ]);

    // Then
    expect(load).toHaveBeenCalledTimes(1);

    expect(client.createdQueues).toEqual([QUEUE]);
    expect(client.handlers.has(QUEUE)).toBe(true);
  });

  it("선택하지 않은 runtime을 종료해도 인스턴스를 만들지 않는다", async () => {
    // Given
    const load = vi.fn(() => new FakePgBossClient());
    const client = new LazyPgBossClient(load);

    // When
    await client.stop();

    // Then
    expect(load).not.toHaveBeenCalled();
  });

  it("종료 뒤 늦게 도착한 요청은 새 인스턴스를 띄우지 않고 실패한다", async () => {
    // Given
    const load = vi.fn(() => new FakePgBossClient());
    const client = new LazyPgBossClient(load);
    await client.start();
    await client.stop();

    // When
    const lateSend = client.send(QUEUE, {}, {});

    // Then
    await expect(lateSend).rejects.toThrow("pg-boss client is stopped");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("종료가 겹쳐도 시작 중이던 클라이언트를 한 번만 닫는다", async () => {
    // Given
    const boss = new FakePgBossClient();
    const existing = vi.fn();
    boss.on("error", existing);
    const client = new LazyPgBossClient(() => boss);
    client.on("error", vi.fn());
    client.on("warning", vi.fn());
    const starting = client.start();

    // When
    await Promise.all([starting, client.stop({ close: true }), client.stop({ close: true })]);

    // Then
    expect(boss.stopCalls).toEqual([{ close: true }]);
    expect(boss.listeners).toEqual([["error", existing]]);
  });

  it("종료가 실패해도 늦게 온 요청에 닫던 클라이언트를 넘기지 않는다", async () => {
    // Given
    const boss = new FakePgBossClient();
    const failure = new Error("shutdown failed");
    vi.spyOn(boss, "stop").mockRejectedValue(failure);
    const client = new LazyPgBossClient(() => boss);
    client.on("warning", vi.fn());
    await client.start();

    // When
    await expect(client.stop()).rejects.toBe(failure);
    const lateSend = client.send(QUEUE, {}, {});

    // Then
    await expect(lateSend).rejects.toThrow("pg-boss client is stopped");
    expect(boss.sendCalls).toHaveLength(0);
    expect(boss.listeners).toEqual([]);
  });

  it("시작 실패 시 열린 자원을 닫고 다음 요청에서 새 인스턴스로 재시도한다", async () => {
    // Given
    const first = new FakePgBossClient();
    const next = new FakePgBossClient();
    const failure = new Error("startup failed");
    vi.spyOn(first, "start").mockRejectedValue(failure);
    const load = vi.fn().mockReturnValueOnce(first).mockReturnValue(next);
    const client = new LazyPgBossClient(load);
    const listener = vi.fn();
    client.on("error", listener);

    // When
    await expect(client.start()).rejects.toBe(failure);
    await client.start();

    // Then
    expect(first.stopCalls).toEqual([{ graceful: false, close: true }]);
    expect(first.listeners).toEqual([]);
    expect(next.listeners).toEqual([["error", listener]]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
