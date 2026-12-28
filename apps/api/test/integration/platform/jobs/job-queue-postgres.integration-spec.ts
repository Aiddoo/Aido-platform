import { delay } from "es-toolkit";
import { PgBoss } from "pg-boss";
import { vi } from "vitest";
import { z } from "zod";

import { JobQueueRegistry } from "#api/platform/jobs/job-queue.registry";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import {
  defineQueue,
  type JobEnvelope,
  type JobRetryPolicy,
  type QueueDefinition,
} from "#api/shared/application/ports/job-queue.port";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";
import { FAST_JOB_POLLING_SECONDS, WORKER_WAIT } from "#test/integration/helpers/fast-job-timing";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase } from "#test/setup/test-database";

const SCHEMA = "pgboss";

const RETRY: JobRetryPolicy = {
  retryLimit: 0,
  retryDelaySeconds: 1,
  retryBackoff: false,
  expireInSeconds: 30,
  retentionSeconds: 14 * 24 * 60 * 60,
  deleteAfterSeconds: 7 * 24 * 60 * 60,
};

const documentSchema = z.object({
  documentId: z.int(),
  // 옛 작업에 없던 필드도 소비 때 parse로 기본값을 채운다
  locale: z.string().default("ko"),
});

type DocumentPayload = z.infer<typeof documentSchema>;

function documentQueue(
  name: string,
  worker: Partial<QueueDefinition<DocumentPayload>["worker"]> = {},
): QueueDefinition<DocumentPayload> {
  return defineQueue({
    name,
    payloadSchema: documentSchema,
    retry: RETRY,
    worker: { localConcurrency: 1, pollingIntervalSeconds: FAST_JOB_POLLING_SECONDS, ...worker },
  });
}

describe("PgBossJobQueueAdapter 통합 테스트 (실제 PostgreSQL)", () => {
  let testDatabase: TestDatabase;
  let boss: PgBoss;
  let jobQueue: PgBossJobQueueAdapter;
  let registry: JobQueueRegistry;
  let transaction: ReturnType<typeof createDatabaseTransactionFixture>;
  let listening = false;

  beforeAll(async () => {
    testDatabase = new TestDatabase();
    const client = await testDatabase.start();
    const connectionString = testDatabase.getConnectionUri();
    const migrator = new PgBoss({ connectionString, schema: SCHEMA, migrate: true });
    await migrator.start();
    await migrator.stop({ graceful: true, timeout: 10_000, close: true });

    boss = new PgBoss({
      connectionString,
      schema: SCHEMA,
      migrate: false,
      createSchema: false,
      max: 3,
      useListenNotify: true,
    });
    boss.on("listening", () => {
      listening = true;
    });
    await boss.start();
    transaction = createDatabaseTransactionFixture(client);
    registry = new JobQueueRegistry();
    jobQueue = new PgBossJobQueueAdapter(
      boss,
      transaction.transactionHost,
      registry,
      createJobQueueConfig(),
    );
  });

  afterAll(async () => {
    await boss?.stop({ graceful: false, close: true });
    await testDatabase?.stop();
  });

  it("기존 큐에서 등록 신호를 켜면 롤백한 작업은 버리고 커밋한 묶음만 전달한다", async () => {
    // Given
    const queue = documentQueue("integration-notify", {
      wakeOnEnqueue: true,
      batchSize: 5,
      burstWhenBatchFull: true,
      pollingIntervalSeconds: 60,
    });
    await boss.createQueue(queue.name, { notify: false });
    const consumer = new PgBossJobQueueAdapter(
      boss,
      transaction.transactionHost,
      registry,
      createJobQueueConfig({ listenNotifyEnabled: true }),
    );
    const received: number[] = [];
    await consumer.work(queue, async (jobs) => {
      received.push(...jobs.map(({ data }) => data.documentId));
    });

    // When
    const rolledBack = transaction.uow.run(async () => {
      await consumer.enqueue(queue, { documentId: 1, locale: "ko" });
      throw new Error("등록 취소");
    });
    await expect(rolledBack).rejects.toThrow("등록 취소");
    await transaction.uow.run(async () => {
      await consumer.enqueueMany(queue, [
        { payload: { documentId: 2, locale: "ko" } },
        { payload: { documentId: 3, locale: "en" } },
      ]);
    });

    // Then
    expect(listening).toBe(true);
    await expect(boss.getQueue(queue.name)).resolves.toMatchObject({ notify: true });
    await vi.waitFor(() => {
      expect(received.toSorted()).toEqual([2, 3]);
    }, WORKER_WAIT);
  });

  it("신호를 끄면 저장된 큐를 재생성하지 않고 원래 폴링 설정으로 되돌린다", async () => {
    // Given
    const queue = documentQueue("integration-notify-disabled", { wakeOnEnqueue: true });
    await boss.createQueue(queue.name, { notify: true });

    // When
    await jobQueue.enqueue(queue, { documentId: 4, locale: "ko" }, { idempotencyKey: "poll" });

    // Then
    await expect(boss.getQueue(queue.name)).resolves.toMatchObject({ notify: false });
    await expect(jobQueue.findPayload(queue, "poll")).resolves.toEqual({
      documentId: 4,
      locale: "ko",
    });
  });

  it("enqueue한 작업을 worker가 정의의 schema로 parse한 payload로 받는다", async () => {
    // Given
    const queue = documentQueue("integration-queue-parse");
    const received: JobEnvelope<DocumentPayload>[] = [];
    await jobQueue.enqueue(queue, { documentId: 1, locale: "en" });
    await boss.send(queue.name, { documentId: 2 });

    // When
    await jobQueue.work(queue, async (jobs) => {
      received.push(...jobs);
    });

    // Then
    await vi.waitFor(() => {
      expect(received.map(({ data }) => data)).toEqual(
        expect.arrayContaining([
          { documentId: 1, locale: "en" },
          { documentId: 2, locale: "ko" },
        ]),
      );
    }, WORKER_WAIT);
    expect(registry.queueNames()).toContain(queue.name);
  });

  it("schema에 맞지 않는 payload는 handler에 오지 않고 실패로 남는다", async () => {
    // Given
    const queue = documentQueue("integration-queue-invalid", { batchSize: 5 });
    const received: unknown[] = [];
    await jobQueue.enqueue(queue, { documentId: 3, locale: "ko" });
    const invalidId = await boss.send(queue.name, { documentId: "not-a-number" });

    // When
    await jobQueue.work(queue, async (jobs) => {
      received.push(...jobs.map(({ data }) => data));
    });

    // Then
    await vi.waitFor(async () => {
      const [invalid] = await boss.findJobs(queue.name, { id: invalidId ?? undefined });
      expect(invalid?.state).toBe("failed");
      expect(received).toEqual([{ documentId: 3, locale: "ko" }]);
    }, WORKER_WAIT);
  });

  it("같은 idempotencyKey로 두 번 등록하면 한 번만 처리한다", async () => {
    // Given
    const queue = documentQueue("integration-queue-idempotent");
    const received: number[] = [];

    // When
    const first = await jobQueue.enqueue(
      queue,
      { documentId: 4, locale: "ko" },
      { idempotencyKey: "document:4" },
    );
    const duplicate = await jobQueue.enqueue(
      queue,
      { documentId: 4, locale: "ko" },
      { idempotencyKey: "document:4" },
    );
    await jobQueue.work(queue, async (jobs) => {
      received.push(...jobs.map(({ data }) => data.documentId));
    });

    // Then
    expect(first).not.toBeNull();
    expect(duplicate).toBeNull();
    await vi.waitFor(async () => {
      const jobs = await boss.findJobs(queue.name);
      expect(jobs.map(({ state }) => state)).toEqual(["completed"]);
    }, WORKER_WAIT);
    expect(received).toEqual([4]);
  });

  it("minPriority 10 worker는 우선순위 0 작업이 쌓여 있어도 10 작업만 가져간다", async () => {
    // Given
    const queue = documentQueue("integration-queue-priority");
    const transactional = documentQueue(queue.name, { minPriority: 10 });
    const received: number[] = [];
    await jobQueue.enqueueMany(queue, [
      { payload: { documentId: 10, locale: "ko" } },
      { payload: { documentId: 11, locale: "ko" } },
      { payload: { documentId: 12, locale: "ko" } },
    ]);
    await jobQueue.enqueue(queue, { documentId: 99, locale: "ko" }, { priority: 10 });

    // When
    await jobQueue.work(transactional, async (jobs) => {
      received.push(...jobs.map(({ data }) => data.documentId));
    });

    // Then
    await vi.waitFor(() => {
      expect(received).toEqual([99]);
    }, WORKER_WAIT);
    const marketing = await boss.findJobs(queue.name, { queued: true });
    expect(marketing.map(({ data }) => data)).toHaveLength(3);
  });

  it("isolateJobFailures worker는 묶음에서 실패한 작업만 실패로 남기고 나머지는 한 번만 처리한다", async () => {
    // Given
    const queue = documentQueue("integration-queue-isolated", {
      batchSize: 3,
      burstWhenBatchFull: true,
      isolateJobFailures: true,
    });
    const ids = await Promise.all(
      [20, 21, 22].map((documentId) => jobQueue.enqueue(queue, { documentId, locale: "ko" })),
    );
    const handled: number[] = [];

    // When
    await jobQueue.work(queue, async (jobs) => {
      for (const { data } of jobs) {
        handled.push(data.documentId);
        if (data.documentId === 21) {
          throw new Error("document 21 failed");
        }
      }
    });

    // Then
    await vi.waitFor(async () => {
      const states = await Promise.all(
        ids.map(async (id) => (await boss.findJobs(queue.name, { id: id ?? undefined }))[0]?.state),
      );
      expect(states).toEqual(["completed", "failed", "completed"]);
    }, WORKER_WAIT);
    expect(handled.sort()).toEqual([20, 21, 22]);
  });

  it("workBatch worker는 묶음을 한 번에 넘기고 handler가 돌려준 작업만 실패로 남긴다", async () => {
    // Given
    const queue = documentQueue("integration-queue-batch-failures", {
      batchSize: 3,
      burstWhenBatchFull: true,
    });
    const ids = await Promise.all(
      [30, 31, 32].map((documentId) => jobQueue.enqueue(queue, { documentId, locale: "ko" })),
    );
    const batchSizes: number[] = [];

    // When
    await jobQueue.workBatch(queue, async (jobs) => {
      batchSizes.push(jobs.length);
      return new Map(
        jobs.flatMap(({ id, data }) =>
          data.documentId === 31 ? [[id, new Error("document 31 failed")] as const] : [],
        ),
      );
    });

    // Then
    await vi.waitFor(async () => {
      const states = await Promise.all(
        ids.map(async (id) => (await boss.findJobs(queue.name, { id: id ?? undefined }))[0]?.state),
      );
      expect(states).toEqual(["completed", "failed", "completed"]);
    }, WORKER_WAIT);
    expect(batchSizes).toEqual([3]);
  });

  it("singleActivePerKey 큐는 같은 실행 key의 작업을 동시에 하나만, 다른 key는 함께 실행한다", async () => {
    // Given
    const queue = defineQueue({
      ...documentQueue("integration-queue-single-active", { localConcurrency: 4 }),
      singleActivePerKey: true,
    });
    const running = new Map<string, number>();
    const peakByKey = new Map<string, number>();
    const finished: number[] = [];
    for (const [documentId, key] of [
      [30, "a"],
      [31, "a"],
      [32, "a"],
      [40, "b"],
    ] as const) {
      await jobQueue.enqueue(
        queue,
        { documentId, locale: key },
        { idempotencyKey: `document:${documentId}`, executionKey: key },
      );
    }

    // When
    await jobQueue.work(queue, async (jobs) => {
      for (const { data } of jobs) {
        const key = data.locale;
        const now = (running.get(key) ?? 0) + 1;
        running.set(key, now);
        peakByKey.set(key, Math.max(peakByKey.get(key) ?? 0, now));
        await delay(300);
        running.set(key, now - 1);
        finished.push(data.documentId);
      }
    });

    // Then
    await vi.waitFor(() => {
      expect(finished.toSorted()).toEqual([30, 31, 32, 40]);
    }, WORKER_WAIT);
    expect(peakByKey.get("a")).toBe(1);
  });

  it("스케줄은 정의의 missed 정책과 key로 등록한다", async () => {
    // Given
    const queue = defineQueue({
      ...documentQueue("integration-queue-schedule"),
      schedules: [
        {
          key: "daily-document",
          cron: "0 3 * * *",
          timezone: "Asia/Seoul",
          missed: "once",
          payload: { documentId: 5, locale: "ko" },
        },
      ],
    });

    // When
    await jobQueue.registerSchedules(queue);

    // Then
    const [schedule] = await boss.getSchedules(queue.name, "daily-document");
    expect(schedule).toMatchObject({
      cron: "0 3 * * *",
      timezone: "Asia/Seoul",
      data: { documentId: 5, locale: "ko" },
      options: { missed: "once" },
    });
  });
});
