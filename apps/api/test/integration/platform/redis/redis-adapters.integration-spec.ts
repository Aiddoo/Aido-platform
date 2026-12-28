import { ThrottlerStorageService } from "@nestjs/throttler";
import { Redis } from "ioredis";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { z } from "zod";

import { RedisCacheStore } from "#api/platform/cache/adapters/redis-cache.store";
import { RedisDedupAdapter } from "#api/platform/dedup/adapters/redis-dedup.adapter";
import { RedisThrottlerStorage } from "#api/platform/throttle/redis-throttler-storage";
import { describeCacheStoreContract } from "#test/contracts/platform/cache-store.contract";
import { describeDedupProviderContract } from "#test/contracts/platform/dedup-provider.contract";
import { describeThrottlerStorageContract } from "#test/contracts/platform/throttler-storage.contract";

const REDIS_PORT = 6379;

describeThrottlerStorageContract({
  name: "@nestjs/throttler 기본 in-memory",
  createStorage: () => new ThrottlerStorageService(),
});

describe.each([
  { name: "Redis", image: "redis:7.4-alpine" },
  { name: "Valkey", image: "valkey/valkey:9.2.2-alpine" },
])("Redis 어댑터 ($name 컨테이너)", ({ name, image }) => {
  let container: StartedTestContainer;
  let redis: Redis;

  // 오프라인 큐가 없어 연결이 없으면 모든 명령이 곧바로 실패한다(운영 command 클라이언트의 fail-fast와 같다)
  const createFailFastClient = (): Redis =>
    new Redis({
      host: container.getHost(),
      port: container.getMappedPort(REDIS_PORT),
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
    });

  beforeAll(async () => {
    container = await new GenericContainer(image)
      .withExposedPorts(REDIS_PORT)
      .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
      .start();
    redis = new Redis({
      host: container.getHost(),
      port: container.getMappedPort(REDIS_PORT),
      maxRetriesPerRequest: 1,
    });
  }, 120_000);

  afterAll(async () => {
    await redis?.quit();
    await container?.stop();
  });

  beforeEach(async () => {
    await redis.flushdb();
  });

  describe("RedisCacheStore", () => {
    describeCacheStoreContract({
      name,
      createStore: async () => {
        await redis.flushdb();
        return new RedisCacheStore(redis, 60_000);
      },
    });

    it("값은 운영 key prefix(cache:) 아래 JSON으로 저장한다", async () => {
      // Given
      const store = new RedisCacheStore(redis, 60_000);

      // When
      await store.set("prefix:key", { count: 1 });

      // Then
      expect(await redis.get("cache:prefix:key")).toBe('{"count":1}');
    });

    it("한 키의 JSON이 깨져도 같은 묶음의 정상 값과 순서를 보존한다", async () => {
      // Given
      const store = new RedisCacheStore(redis, 60_000);
      await redis.mset("cache:valid", "12", "cache:damaged", "{");

      // When
      const result = await store.mget(["valid", "damaged", "valid"], z.number());

      // Then
      expect(result).toEqual([12, undefined, 12]);
      expect(store.getStats()).toMatchObject({ hits: 2, misses: 1 });
    });

    it("연결이 끊겨도 읽기는 미스, 쓰기는 조용히 넘어간다", async () => {
      // Given
      const broken = createFailFastClient();
      const store = new RedisCacheStore(broken, 60_000);

      // When
      await store.set("offline", 1);
      await store.invalidate({
        valueKeysByGenerationKey: new Map([["generation", new Set(["offline"])]]),
        generation: "next",
        ttlMs: 60_000,
      });
      const value = await store.get("offline", z.number());

      // Then
      expect(value).toBeUndefined();
      expect(await store.has("offline")).toBe(false);
      broken.disconnect();
    });
  });

  describe("RedisDedupAdapter", () => {
    describeDedupProviderContract({
      name,
      createProvider: () => new RedisDedupAdapter(redis),
    });

    it("Redis에 닿지 못하면 처리된 항목이 없는 것으로 본다(fail-open, DB unique index가 최종 방어선)", async () => {
      // Given
      const broken = createFailFastClient();
      const dedup = new RedisDedupAdapter(broken);

      // When
      await dedup.addMembers("offline", ["a"], 60_000);

      // Then
      expect(await dedup.filterMembers("offline", ["a"])).toEqual(new Set());
      broken.disconnect();
    });
  });

  describe("RedisThrottlerStorage", () => {
    describeThrottlerStorageContract({
      name,
      createStorage: () => new RedisThrottlerStorage(redis),
    });

    it("스크립트 캐시가 사라져도 이전 횟수를 이어서 한 번만 차단한다", async () => {
      // Given
      const storage = new RedisThrottlerStorage(redis);
      await storage.increment("account", 60_000, 1, 60_000, "default");
      await redis.script("FLUSH");

      // When
      const record = await storage.increment("account", 60_000, 1, 60_000, "default");

      // Then
      expect(record).toMatchObject({ totalHits: 2, isBlocked: true });
      expect(record.timeToBlockExpire).toBeGreaterThan(0);
    });

    it("Redis에 닿지 못하면 요청을 막지 않는다(fail-open)", async () => {
      // Given
      const broken = createFailFastClient();
      const storage = new RedisThrottlerStorage(broken);

      // When
      const record = await storage.increment("offline", 60_000, 1, 60_000, "default");

      // Then
      expect(record).toEqual({
        totalHits: 0,
        timeToExpire: 0,
        isBlocked: false,
        timeToBlockExpire: 0,
      });
      broken.disconnect();
    });
  });
});
