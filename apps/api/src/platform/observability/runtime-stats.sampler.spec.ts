import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { databaseConfig } from "#api/platform/config/database.config";
import { createDatabase } from "#api/platform/database/database.client";
import { createPostgresPool } from "#api/platform/database/postgres-pool";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { recordNestLogs } from "#test/setup/record-nest-logs";

import { RUNTIME_STATS_INTERVAL_MS } from "./runtime-stats.js";
import { RuntimeStatsSampler } from "./runtime-stats.sampler.js";

function setup() {
  const logs = recordNestLogs();
  const pool = createPostgresPool(
    databaseConfig.parse({ DATABASE_URL: "postgresql://unused:private-value@localhost/unused" }),
  );
  const sampler = new RuntimeStatsSampler(
    createDatabase(pool),
    new RecordingOperationalAlert(),
    new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
    new InMemoryJobQueue(),
  );
  return { logs, pool, sampler };
}

describe("RuntimeStatsSampler", () => {
  it("획득 실패와 외부 버퍼는 비공개 로그에만 남기고 DB 주소와 오류 원문을 싣지 않는다", async () => {
    // Given
    const { logs, pool, sampler } = setup();
    await pool.end();
    const failure = await pool.connect().catch((error: unknown) => error);

    // When
    sampler.sample();

    // Then
    expect(failure).toBeInstanceOf(Error);
    expect(logs.messagesAt("log")).toContainEqual({
      event: "observability.runtime-stats.resources.sampled",
      pool: { totalCount: 0, idleCount: 0, waitingCount: 0 },
      poolMax: 10,
      acquisitions: {
        count: 1,
        queued: { count: 0, p95Ms: null, p99Ms: null, maxMs: null },
        failedCount: 1,
        waitTimeoutCount: 0,
        connectionTimeoutCount: 0,
        peakWaitingCount: 0,
        p95Ms: expect.any(Number),
        p99Ms: expect.any(Number),
        maxMs: expect.any(Number),
      },
      jobPool: null,
      eventLoopDelayP99Ms: 0,
      heapUsedBytes: expect.any(Number),
      heapLimitBytes: expect.any(Number),
      rssBytes: expect.any(Number),
      externalBytes: expect.any(Number),
      arrayBuffersBytes: expect.any(Number),
    });
    expect(logs.text).not.toContain("private-value");
    expect(logs.text).not.toContain("Cannot use a pool");
    expect(sampler.latest()).toEqual({
      sampledAtMs: expect.any(Number),
      eventLoopDelayP99Ms: 0,
      heapUsedBytes: expect.any(Number),
      heapLimitBytes: expect.any(Number),
      rssBytes: expect.any(Number),
      pool: { totalCount: 0, idleCount: 0, waitingCount: 0 },
      cache: { hits: 0, misses: 0, keys: 0 },
    });
  });

  it("초기화가 겹쳐도 한 주기에 한 번만 재고 종료 뒤 표본을 만들지 않는다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { logs, pool, sampler } = setup();
    try {
      sampler.onModuleInit();
      sampler.onModuleInit();

      // When
      vi.advanceTimersByTime(RUNTIME_STATS_INTERVAL_MS);
      const last = sampler.latest();
      sampler.onModuleDestroy();
      vi.advanceTimersByTime(RUNTIME_STATS_INTERVAL_MS);

      // Then
      expect(last).not.toBeNull();
      expect(sampler.latest()).toBe(last);
      expect(logs.messagesAt("log")).toHaveLength(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      sampler.onModuleDestroy();
      vi.useRealTimers();
      await pool.end();
    }
  });
});
