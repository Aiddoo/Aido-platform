import { sql } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { vi } from "vitest";
import { z } from "zod";

import { JobQueueRegistry } from "#api/platform/jobs/job-queue.registry";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import {
  defineQueue,
  type JobRetryPolicy,
  type QueueDefinition,
} from "#api/shared/application/ports/job-queue.port";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";
import { FAST_JOB_POLLING_SECONDS, WORKER_WAIT } from "#test/integration/helpers/fast-job-timing";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { TestDatabase } from "#test/setup/test-database";

const SCHEMA = "pgboss";

const RETRY: JobRetryPolicy = {
  retryLimit: 1,
  retryDelaySeconds: 1,
  retryBackoff: false,
  expireInSeconds: 30,
  retentionSeconds: 14 * 24 * 60 * 60,
  deleteAfterSeconds: 7 * 24 * 60 * 60,
};

const documentSchema = z.object({ documentId: z.int() });
type DocumentPayload = z.infer<typeof documentSchema>;

function documentQueue(
  name: string,
  overrides: Partial<QueueDefinition<DocumentPayload>> = {},
): QueueDefinition<DocumentPayload> {
  return defineQueue({
    name,
    payloadSchema: documentSchema,
    retry: RETRY,
    worker: { localConcurrency: 1, pollingIntervalSeconds: FAST_JOB_POLLING_SECONDS },
    ...overrides,
  });
}

describe("PgBossJobQueueAdapter 내구성 통합 테스트 (실제 PostgreSQL)", () => {
  let testDatabase: TestDatabase;
  let boss: PgBoss;
  let jobQueue: PgBossJobQueueAdapter;
  let transaction: ReturnType<typeof createDatabaseTransactionFixture>;

  function createJobQueue(): PgBossJobQueueAdapter {
    boss = new PgBoss({
      connectionString: testDatabase.getConnectionUri(),
      schema: SCHEMA,
      migrate: false,
      createSchema: false,
      max: 3,
    });
    return new PgBossJobQueueAdapter(
      boss,
      transaction.transactionHost,
      new JobQueueRegistry(),
      createJobQueueConfig(),
    );
  }

  beforeAll(async () => {
    testDatabase = new TestDatabase();
    const client = await testDatabase.start();
    const connectionString = testDatabase.getConnectionUri();

    const migrator = new PgBoss({
      connectionString,
      schema: SCHEMA,
      migrate: true,
      createSchema: true,
    });
    await migrator.start();
    await migrator.stop({ graceful: true, timeout: 10_000, close: true });

    transaction = createDatabaseTransactionFixture(client);
    jobQueue = createJobQueue();
    await jobQueue.start();

    await client.execute(sql`
      CREATE TABLE IF NOT EXISTS public.job_runtime_probe (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  });

  afterAll(async () => {
    await jobQueue?.stop();
    await testDatabase?.stop();
  });

  it("enqueue한 작업을 처리하고 완료 상태로 보존한다", async () => {
    // Given
    const queue = documentQueue("integration-complete");
    const id = await jobQueue.enqueue(queue, { documentId: 1 }, { idempotencyKey: "complete:1" });
    const handled = vi.fn().mockResolvedValue(undefined);

    // When
    await jobQueue.work(queue, handled);

    // Then
    await vi.waitFor(async () => {
      expect(handled).toHaveBeenCalledTimes(1);
      const jobs = await boss.findJobs(queue.name, { id: id ?? undefined });
      expect(jobs[0]?.state).toBe("completed");
    }, WORKER_WAIT);
  });

  it("startAfter 전에는 처리하지 않고 이후에 처리한다", async () => {
    // Given
    const queue = documentQueue("integration-delayed");
    const handled = vi.fn().mockResolvedValue(undefined);
    // pg-boss가 startAfter를 DB 시계와 비교하므로 지연도 DB 시계에서 잰다
    const {
      rows: [clock],
    } = await testDatabase
      .getClient()
      .execute<{ nowMs: number }>(
        sql`SELECT (extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "nowMs"`,
      );
    if (clock == null) {
      throw new Error("DB 시각을 읽지 못했다");
    }
    await jobQueue.enqueue(
      queue,
      { documentId: 2 },
      {
        idempotencyKey: "delayed:2",
        startAfter: Temporal.Instant.fromEpochMilliseconds(Math.ceil(clock.nowMs) + 3000),
      },
    );

    // When
    await jobQueue.work(queue, handled);

    // Then
    // 일어나지 않음을 보는 확인이라 등록 직후 fetch와 polling 한 번이 지날 만큼만 기다린다
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(handled).not.toHaveBeenCalled();
    await vi.waitFor(async () => {
      expect(handled).toHaveBeenCalledTimes(1);
    }, WORKER_WAIT);
  });

  it("enqueueMany는 한 번에 등록하고 이미 있는 idempotencyKey는 enqueue처럼 건너뛴다", async () => {
    // Given
    const queue = documentQueue("integration-enqueue-many");
    await jobQueue.enqueue(queue, { documentId: 1 }, { idempotencyKey: "many:1" });

    // When
    await jobQueue.enqueueMany(queue, [
      { payload: { documentId: 1 }, idempotencyKey: "many:1" },
      { payload: { documentId: 2 }, idempotencyKey: "many:2" },
    ]);

    // Then
    const first = await boss.findJobs(queue.name, { key: "many:1" });
    const second = await boss.findJobs(queue.name, { key: "many:2" });
    expect(first).toHaveLength(1);
    expect(second.map((job) => job.data)).toEqual([{ documentId: 2 }]);
  });

  it("재시도 소진 작업을 dead-letter queue에 보존한다", async () => {
    // Given
    const deadLetterQueue = documentQueue("integration-retry-dead-letter");
    const queue = documentQueue("integration-retry", {
      deadLetter: { queue: deadLetterQueue.name, jobPolicy: RETRY },
    });
    const handled = vi.fn().mockRejectedValue(new Error("expected failure"));
    const deadLetterHandled = vi.fn().mockRejectedValue(new Error("database still unavailable"));
    await jobQueue.work(deadLetterQueue, deadLetterHandled);
    await jobQueue.enqueue(queue, { documentId: 4 }, { idempotencyKey: "retry:4" });

    // When
    await jobQueue.work(queue, handled);

    // Then
    await vi.waitFor(async () => {
      expect(handled).toHaveBeenCalledTimes(2);
      const deadJobs = await boss.findJobs(deadLetterQueue.name);
      expect(deadJobs).toHaveLength(1);
      expect(deadJobs[0]?.data).toEqual({ documentId: 4 });
      expect(deadLetterHandled).toHaveBeenCalledTimes(2);
      expect(deadJobs[0]?.state).toBe("failed");
      await expect(boss.getQueue(deadLetterQueue.name)).resolves.toMatchObject({
        retryLimit: 1,
        retryDelay: 1,
        retryBackoff: false,
      });
    }, WORKER_WAIT);
  });

  it("같은 스케줄 key 등록은 하나의 스케줄로 교체된다", async () => {
    // Given
    const schedule = { key: "weekly", timezone: "UTC", missed: "skip" } as const;
    const first = documentQueue("integration-schedule", {
      schedules: [{ ...schedule, cron: "0 1 * * 1", payload: { documentId: 1 } }],
    });
    const second = documentQueue("integration-schedule", {
      schedules: [{ ...schedule, cron: "0 2 * * 1", payload: { documentId: 2 } }],
    });

    // When
    await jobQueue.registerSchedules(first);
    await jobQueue.registerSchedules(second);

    // Then
    const schedules = await boss.getSchedules(first.name, "weekly");
    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      name: first.name,
      key: "weekly",
      cron: "0 2 * * 1",
      data: { documentId: 2 },
    });
  });

  it("API 재시작 중에도 대기 작업이 유실되지 않는다", async () => {
    // Given
    const queue = documentQueue("integration-restart");
    const id = await jobQueue.enqueue(queue, { documentId: 5 }, { idempotencyKey: "restart:5" });
    await jobQueue.stop();

    // When
    jobQueue = createJobQueue();
    await jobQueue.start();
    const handled = vi.fn().mockResolvedValue(undefined);
    await jobQueue.work(queue, handled);

    // Then
    await vi.waitFor(async () => {
      expect(handled).toHaveBeenCalledTimes(1);
      const jobs = await boss.findJobs(queue.name, { id: id ?? undefined });
      expect(jobs[0]?.state).toBe("completed");
    }, WORKER_WAIT);
  });

  it("서버가 내려간 사이 놓친 예약은 missed가 once면 켤 때 한 번만 보내고 skip이면 보내지 않는다", async () => {
    // Given
    const client = testDatabase.getClient();
    // 켤 때의 60초 발송 창과 겹치지 않게 DB 시계로 6시간 전을 고른다
    const {
      rows: [missedAt],
    } = await client.execute<{ cron: string }>(
      sql`SELECT to_char((now() - interval '6 hours') AT TIME ZONE 'UTC', 'FMMI FMHH24 * * *') AS cron`,
    );
    if (missedAt == null) {
      throw new Error("DB 시각을 읽지 못했다");
    }
    const schedule = { cron: missedAt.cron, timezone: "UTC", payload: { documentId: 7 } } as const;
    const once = documentQueue("integration-missed-once", {
      schedules: [{ ...schedule, key: "daily-once", missed: "once" }],
    });
    const skip = documentQueue("integration-missed-skip", {
      schedules: [{ ...schedule, key: "daily-skip", missed: "skip" }],
    });
    await jobQueue.registerSchedules(once);
    await jobQueue.registerSchedules(skip);
    await jobQueue.stop();
    // 4일 전에 등록하고 3일 전에 내려간 서버로 만든다. pg-boss는 sent_on보다 늦은 회차만 보낸다
    await client.execute(
      sql`UPDATE pgboss.schedule SET created_on = now() - interval '4 days', sent_on = now() - interval '4 days' WHERE name IN (${once.name}, ${skip.name})`,
    );
    await client.execute(sql`UPDATE pgboss.version SET cron_on = now() - interval '3 days'`);
    const restart = async () => {
      jobQueue = createJobQueue();
      await jobQueue.start();
      // 배포마다 도는 스케줄 재등록이 놓친 실행을 지우거나 다시 만들지 않는지 함께 본다
      await jobQueue.registerSchedules(once);
      await jobQueue.registerSchedules(skip);
    };

    // When
    await restart();
    await vi.waitFor(async () => {
      expect(await boss.findJobs(once.name)).toHaveLength(1);
    }, WORKER_WAIT);
    await jobQueue.stop();
    await client.execute(sql`UPDATE pgboss.version SET cron_on = now() - interval '50 seconds'`);
    await restart();
    await vi.waitFor(async () => {
      const {
        rows: [pass],
      } = await client.execute<{ ran: boolean }>(
        sql`SELECT cron_on > now() - interval '40 seconds' AS ran FROM pgboss.version`,
      );
      expect(pass?.ran).toBe(true);
    }, WORKER_WAIT);

    // Then
    const onceJobs = await boss.findJobs(once.name);
    expect(onceJobs.map((job) => job.data)).toEqual([{ documentId: 7 }]);
    expect(await boss.findJobs(skip.name)).toHaveLength(0);
  });

  it("빈 목록은 건너뛰고 대량 취소는 앞뒤 예약만 지우며 다른 키를 보존한다", async () => {
    // Given
    const queue = documentQueue("integration-bulk-cancel");
    const keys = Array.from({ length: 10_001 }, (_, index) => `reminder:${index}`);
    await jobQueue.enqueueMany(queue, [
      { payload: { documentId: 1 }, idempotencyKey: "reminder:0" },
      { payload: { documentId: 2 }, idempotencyKey: "reminder:10000" },
      { payload: { documentId: 3 }, idempotencyKey: "preserved" },
    ]);

    // When
    await transaction.uow.run(async () => {
      await jobQueue.cancel(queue, []);
      await jobQueue.cancel(queue, keys);
    });

    // Then
    await expect(jobQueue.findPayload(queue, "reminder:0")).resolves.toBeNull();
    await expect(jobQueue.findPayload(queue, "reminder:10000")).resolves.toBeNull();
    await expect(jobQueue.findPayload(queue, "preserved")).resolves.toEqual({ documentId: 3 });
  });

  it("여러 예약을 취소하고 같은 키로 다시 넣어도 롤백하면 원래 작업이 남는다", async () => {
    // Given
    const queue = documentQueue("integration-cancel-rollback");
    const firstKey = "document:one";
    const secondKey = "document:two";
    const duringUpdate: (DocumentPayload | null)[] = [];
    await jobQueue.enqueueMany(queue, [
      { payload: { documentId: 1 }, idempotencyKey: firstKey },
      { payload: { documentId: 2 }, idempotencyKey: secondKey },
    ]);

    // When
    const outcome = transaction.uow.run(async () => {
      await jobQueue.cancel(queue, [firstKey, secondKey]);
      await jobQueue.enqueue(queue, { documentId: 3 }, { idempotencyKey: firstKey });
      duringUpdate.push(
        await jobQueue.findPayload(queue, firstKey),
        await jobQueue.findPayload(queue, secondKey),
      );
      throw new Error("업무 취소");
    });

    // Then
    await expect(outcome).rejects.toThrow("업무 취소");
    expect(duringUpdate).toEqual([{ documentId: 3 }, null]);
    await expect(jobQueue.findPayload(queue, firstKey)).resolves.toEqual({ documentId: 1 });
    await expect(jobQueue.findPayload(queue, secondKey)).resolves.toEqual({ documentId: 2 });
  });

  it("업무 트랜잭션 rollback 시 업무 row와 queue row가 함께 사라진다", async () => {
    // Given
    const client = testDatabase.getClient();
    const queue = documentQueue("integration-transaction");
    const probeId = "rollback-probe";

    // When
    const outcome = transaction.uow.run(async () => {
      await transaction.transactionHost.tx.execute(
        sql`INSERT INTO public.job_runtime_probe (id) VALUES (${probeId})`,
      );
      await jobQueue.enqueue(queue, { documentId: 6 }, { idempotencyKey: probeId });
      await jobQueue.enqueueMany(queue, [
        { payload: { documentId: 6 }, idempotencyKey: `${probeId}:batch` },
      ]);
      throw new Error("force rollback");
    });

    // Then
    await expect(outcome).rejects.toThrow("force rollback");
    const { rows } = await client.execute<{ count: number }>(
      sql`SELECT COUNT(*)::int AS count FROM public.job_runtime_probe WHERE id = ${probeId}`,
    );
    const jobs = await boss.findJobs(queue.name, { key: probeId });
    const batchJobs = await boss.findJobs(queue.name, { key: `${probeId}:batch` });
    expect(rows[0]?.count).toBe(0);
    expect(jobs).toHaveLength(0);
    expect(batchJobs).toHaveLength(0);
  });
});
