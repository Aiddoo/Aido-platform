import { performance } from "node:perf_hooks";

import { TransactionHost } from "@nestjs-cls/transactional";
import { Test, type TestingModule } from "@nestjs/testing";

import type { AggregationInputs } from "#api/modules/ai-assistance/ai-reports/domain/ai-reports.constants";
import { assembleAggregatedData } from "#api/modules/ai-assistance/ai-reports/domain/report-aggregation.domain-service";
import { DrizzleTodoStatsReader } from "#api/modules/ai-assistance/ai-reports/infrastructure/persistence/drizzle-todo-stats.reader";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { requireRecord } from "#api/platform/database/database-error.util";
import { PostgresTimezoneReader } from "#api/platform/database/postgres-timezone.reader";
import { todo, todoCategory, user as userTable } from "#api/platform/database/schema/index";
import { instantFromDate, instantToDate } from "#api/shared/domain/time/instant";
import { plainDateFromDate } from "#api/shared/domain/time/plain-date";
import { nowInstant, wallClockInstant } from "#test/fixtures/platform/clock.fixture";
import { createTestClient, createTransactionHost } from "#test/setup/database-context";
import { TestDatabase } from "#test/setup/test-database";

import { readParallelCounts, readSequentialCounts, toBaselineInputs } from "./report-baselines.js";

// 그룹 키가 다른 SQL끼리 비교하므로 같은 합계의 카테고리는 ID순으로 입력한다.
function comparableReport(
  inputs: AggregationInputs,
  period: Parameters<typeof assembleAggregatedData>[1],
) {
  const categoryCounts = inputs.categoryCounts.toSorted(
    (left, right) => left.categoryId - right.categoryId,
  );
  return assembleAggregatedData({ ...inputs, categoryCounts }, period, "기타");
}

it("같은 DB와 풀에서 병렬 8조회, 순차 5조회, 시각별 4조회의 결과와 비용을 비교한다", async () => {
  // Given
  let module: TestingModule | undefined;
  let measured: { statements: number; selects: number; peakConnections: number } | undefined;
  const dailyStatements: { text: string; values: unknown[] }[] = [];
  const onStatement = (statement: string, values: unknown[]) => {
    if (measured != null) {
      measured.statements++;
      if (/^\s*select\b/i.test(statement)) {
        measured.selects++;
        if (statement.includes("completion_hour")) {
          dailyStatements.push({ text: statement, values });
        }
      }
    }
  };
  const profileReads = async (fetch: () => Promise<unknown>) => {
    measured = { statements: 0, selects: 0, peakConnections: 0 };
    try {
      await fetch();
      return measured;
    } finally {
      measured = undefined;
    }
  };
  const testDb = new TestDatabase({
    createClient: (connectionUri) => {
      const client = createTestClient(connectionUri, {}, onStatement);
      let inUse = 0;
      client.$client.on("acquire", () => {
        inUse++;
        if (measured != null) {
          measured.peakConnections = Math.max(measured.peakConnections, inUse);
        }
      });
      client.$client.on("release", () => {
        inUse--;
      });
      return client;
    },
  });
  try {
    const client = await testDb.start();
    module = await Test.createTestingModule({
      providers: [
        DrizzleTodoStatsReader,
        PostgresTimezoneReader,
        {
          provide: CacheStorePort,
          useValue: new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
        },
        {
          provide: TransactionHost,
          useValue: createTransactionHost(client),
        },
      ],
    }).compile();
    const reader = module.get(DrizzleTodoStatsReader);
    const measure = async (fetch: () => Promise<unknown>) => {
      const samples: number[] = [];
      const cpu = process.cpuUsage();
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        await fetch();
        samples.push(performance.now() - start);
      }
      const elapsedCpu = process.cpuUsage(cpu);
      return { samples, cpuMs: (elapsedCpu.user + elapsedCpu.system) / 1000 };
    };
    const summarize = (rounds: Awaited<ReturnType<typeof measure>>[]) => {
      const samples = rounds.flatMap((round) => round.samples).sort((a, b) => a - b);
      return {
        sampleCount: samples.length,
        roundP50Ms: rounds.map(
          (round) =>
            round.samples.toSorted((a, b) => a - b)[Math.ceil(round.samples.length * 0.5) - 1],
        ),
        p50Ms: samples[Math.ceil(samples.length * 0.5) - 1],
        p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
        nodeCpuMs: rounds.reduce((total, round) => total + round.cpuMs, 0),
      };
    };
    for (const rowCount of [1000, 10_000, 100_000]) {
      await testDb.cleanup();
      const user = requireRecord(
        (
          await client
            .insert(userTable)
            .values({
              email: "benchmark@test.aido.app",
              userTag: "BENCH001",
              status: "ACTIVE",
              updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
            })
            .returning()
        )[0],
      );
      const categories = await client
        .insert(todoCategory)
        .values(
          Array.from({ length: 5 }, (_, i) => ({
            userId: user.id,
            name: `category-${i}`,
            color: "#FF0000",
            updatedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
            sortOrder: i,
          })),
        )
        .returning();
      for (let offset = 0; offset < rowCount; offset += 1000) {
        await client.insert(todo).values(
          Array.from({ length: Math.min(1000, rowCount - offset) }, (_, index) => {
            const i = offset + index;
            const startDate = new Date(Date.UTC(2026, 1, 16 + (i % 14)));
            const category = categories[i % categories.length];
            if (category === undefined) {
              throw new Error("Benchmark category missing");
            }
            return {
              userId: user.id,
              categoryId: category.id,
              title: `todo-${i}`,
              startDate: plainDateFromDate(startDate),
              completed: i % 3 !== 0,
              completedAt:
                i % 3 !== 0
                  ? instantFromDate(
                      new Date(startDate.getTime() + (i % 24) * 3_600_000 + (i % 3600) * 1000),
                    )
                  : null,
              updatedAt: nowInstant(),
            };
          }),
        );
      }
      const params = {
        userId: user.id,
        startDate: instantToDate(wallClockInstant("2026-02-23", "00:00", "Asia/Seoul")),
        endDate: instantToDate(wallClockInstant("2026-03-02", "00:00", "Asia/Seoul")),
        prevStartDate: instantToDate(wallClockInstant("2026-02-16", "00:00", "Asia/Seoul")),
        prevEndDate: instantToDate(wallClockInstant("2026-02-23", "00:00", "Asia/Seoul")),
        timezone: "Asia/Seoul",
      };

      const parallel = () => readParallelCounts(client, params);
      const sequential = () => readSequentialCounts(client, params);
      const grouped = () => reader.fetchAggregationInputs(params);

      // When
      const original = await parallel();
      const previous = await sequential();
      const current = await grouped();
      const expected = comparableReport(toBaselineInputs(original, params.timezone), params);

      // Then
      expect(comparableReport(toBaselineInputs(previous, params.timezone), params)).toEqual(
        expected,
      );
      expect(comparableReport(current, params)).toEqual(expected);

      // When
      for (let warmup = 0; warmup < 5; warmup++) {
        await parallel();
        await sequential();
        await grouped();
      }
      const parallelReads = await profileReads(parallel);
      const sequentialReads = await profileReads(sequential);
      const groupedReads = await profileReads(grouped);
      // 같은 풀에서 일별 SELECT를 계측 구간 밖에서 다시 읽어 DB가 반환한 행 수를 센다.
      const dailyStatement = requireRecord(dailyStatements.pop());
      const daily = await client.$client.query(dailyStatement);

      // Then
      expect(parallelReads.selects).toBe(8);
      expect(sequentialReads.selects).toBe(5);
      expect(groupedReads.selects).toBe(4);
      expect(groupedReads.peakConnections).toBe(1);
      expect(current.completionHours.length).toBeLessThanOrEqual(24);
      // 하루에 현지 시각 24개, 시각 없는 완료, 미완료까지다.
      expect(daily.rows.length).toBeGreaterThan(0);
      expect(daily.rows.length).toBeLessThanOrEqual(7 * (24 + 2));

      // 각 순서로 한 번씩 측정한다. RSS는 데이터 생성과 세 경로가 공유하는 프로세스 전체 값이다.
      const sample = (fetch: () => Promise<unknown>) => {
        const rounds: Awaited<ReturnType<typeof measure>>[] = [];
        return {
          run: async () => {
            rounds.push(await measure(fetch));
          },
          summary: () => summarize(rounds),
        };
      };
      const parallelSamples = sample(parallel);
      const sequentialSamples = sample(sequential);
      const groupedSamples = sample(grouped);
      let sharedPeakRssMiB = process.memoryUsage().rss / 1024 / 1024;
      for (const order of [
        [parallelSamples, sequentialSamples, groupedSamples],
        [sequentialSamples, groupedSamples, parallelSamples],
        [groupedSamples, parallelSamples, sequentialSamples],
        [groupedSamples, sequentialSamples, parallelSamples],
        [sequentialSamples, parallelSamples, groupedSamples],
        [parallelSamples, groupedSamples, sequentialSamples],
      ]) {
        for (const path of order) {
          await path.run();
          sharedPeakRssMiB = Math.max(sharedPeakRssMiB, process.memoryUsage().rss / 1024 / 1024);
        }
      }
      process.stdout.write(
        `${JSON.stringify({
          count: rowCount,
          parallel: {
            ...parallelSamples.summary(),
            ...parallelReads,
            completedInstants: original.completedTodos.length,
          },
          sequential: {
            ...sequentialSamples.summary(),
            ...sequentialReads,
            completedInstants: previous.completedTodos.length,
          },
          grouped: {
            ...groupedSamples.summary(),
            ...groupedReads,
            dailyRows: daily.rows.length,
            completionHourBuckets: current.completionHours.length,
          },
          sharedPeakRssMiB,
        })}\n`,
      );
    }
  } finally {
    try {
      await module?.close();
    } finally {
      await testDb.stop();
    }
  }
}, 300_000);
