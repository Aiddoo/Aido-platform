import { z } from "zod";

import { FixedClock } from "#test/doubles/platform/fixed-clock";

import { InMemoryCacheStore } from "./adapters/in-memory-cache.store.js";
import { GenerationGuardedCache } from "./generation-guarded-cache.js";

const KEY = { valueKey: "test:value:user-1", generationKey: "test:generation:user-1" };
const TTL_MS = 60_000;

function setUp(maxItems = 100) {
  const clock = new FixedClock(Temporal.Instant.from("2026-12-01T00:00:00Z"));
  const store = new InMemoryCacheStore({
    defaultTtlMs: TTL_MS,
    maxItems,
    nowMs: () => clock.now().epochMilliseconds,
  });
  const cache = new GenerationGuardedCache(store, TTL_MS);
  return { store, cache, clock };
}

describe("GenerationGuardedCache — 커밋 전에 읽은 값의 재저장 막기", () => {
  it("무효화가 없으면 factory 값을 저장해 다음 읽기는 factory를 부르지 않는다", async () => {
    // Given
    const { cache } = setUp();
    await cache.wrap({ key: KEY, schema: z.string(), factory: async () => "first", ttlMs: TTL_MS });

    // When
    const second = await cache.wrap({
      key: KEY,
      schema: z.string(),
      factory: async () => "second",
      ttlMs: TTL_MS,
    });

    // Then
    expect(second).toBe("first");
  });

  it("factory가 읽은 뒤 쓰기의 커밋 후 무효화가 오면 읽은 값은 돌려주되 저장하지 않는다", async () => {
    // Given
    const { store, cache } = setUp();
    const readBeforeCommit = async () => {
      await cache.invalidate(KEY);
      return "stale";
    };

    // When
    const returned = await cache.wrap({
      key: KEY,
      schema: z.string(),
      factory: readBeforeCommit,
      ttlMs: TTL_MS,
    });
    const next = await cache.wrap({
      key: KEY,
      schema: z.string(),
      factory: async () => "fresh",
      ttlMs: TTL_MS,
    });

    // Then
    expect(returned).toBe("stale");
    expect(next).toBe("fresh");
    expect(await store.get(KEY.valueKey, z.string())).toBe("fresh");
  });

  it("조회 중 무효화 세대까지 만료되면 처음 읽었던 값을 다시 저장하지 않는다", async () => {
    // Given
    const { store, cache, clock } = setUp();
    const factory = async () => {
      await cache.invalidate(KEY);
      clock.advanceBy({ milliseconds: TTL_MS + 1 });
      return "stale";
    };

    // When
    const result = await cache.wrap({ key: KEY, schema: z.string(), factory, ttlMs: TTL_MS });

    // Then
    expect(result).toBe("stale");
    expect(await store.has(KEY.valueKey)).toBe(false);
    expect(await store.has(KEY.generationKey)).toBe(false);
  });

  it("LRU가 세대를 내보내고 새 조회가 끝나도 늦은 조회는 새 값을 덮지 않는다", async () => {
    // Given
    const { store, cache } = setUp(2);
    const other = new GenerationGuardedCache(store, TTL_MS);
    const request = { key: KEY, schema: z.string(), ttlMs: TTL_MS };
    const factory = async () => {
      await store.set("a", 1);
      await store.set("b", 2);
      await other.wrap({ ...request, factory: async () => "fresh" });
      return "stale";
    };

    // When
    const result = await cache.wrap({ ...request, factory });

    // Then
    expect(result).toBe("stale");
    expect(await store.get(KEY.valueKey, z.string())).toBe("fresh");
  });

  it("저장된 null은 적중이므로 새 세대를 만들지 않는다", async () => {
    // Given
    const { store, cache } = setUp();
    await store.set(KEY.valueKey, null);

    // When
    const result = await cache.wrap({
      key: KEY,
      schema: z.string().nullable(),
      factory: async () => "miss",
      ttlMs: TTL_MS,
    });

    // Then
    expect(result).toBeNull();
    expect(await store.has(KEY.generationKey)).toBe(false);
  });

  it.each([undefined, null])("factory 결과가 %s이면 값을 저장하지 않는다", async (value) => {
    // Given
    const { store, cache } = setUp();

    // When
    const result = await cache.wrap({
      key: KEY,
      schema: z.string().nullish(),
      factory: async () => value,
      ttlMs: TTL_MS,
    });

    // Then
    expect(result).toBe(value);
    expect(await store.has(KEY.valueKey)).toBe(false);
  });

  it("값은 factory 결과로 정한 TTL이 지나면 만료되고 세대 TTL은 유지된다", async () => {
    // Given
    const { store, cache, clock } = setUp();
    await cache.wrap({
      key: KEY,
      schema: z.number(),
      factory: async () => 250,
      ttlMs: (value) => value,
    });

    // When
    clock.advanceBy({ milliseconds: 251 });

    // Then
    expect(await store.has(KEY.valueKey)).toBe(false);
    expect(await store.has(KEY.generationKey)).toBe(true);
  });

  it("같은 세대의 동시 미스 둘은 factory를 한 번만 부르고 같은 값을 받는다", async () => {
    // Given
    const { cache } = setUp();
    let factoryCalls = 0;
    const factory = async () => {
      factoryCalls += 1;
      await Promise.resolve();
      return `value-${factoryCalls}`;
    };

    // When
    const results = await Promise.all([
      cache.wrap({ key: KEY, schema: z.string(), factory, ttlMs: TTL_MS }),
      cache.wrap({ key: KEY, schema: z.string(), factory, ttlMs: TTL_MS }),
    ]);

    // Then
    expect(factoryCalls).toBe(1);
    expect(results).toEqual(["value-1", "value-1"]);
  });

  it("무효화 뒤에 온 미스는 커밋 전에 시작한 factory를 기다리지 않고 새로 읽는다", async () => {
    // Given
    const { store, cache } = setUp();
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const staleRead = cache.wrap({
      key: KEY,
      schema: z.string(),
      factory: async () => {
        started.resolve();
        await release.promise;
        return "stale";
      },
      ttlMs: TTL_MS,
    });
    await started.promise;
    await cache.invalidate(KEY);

    // When
    const freshRead = await cache.wrap({
      key: KEY,
      schema: z.string(),
      factory: async () => "fresh",
      ttlMs: TTL_MS,
    });
    release.resolve();

    // Then
    expect(freshRead).toBe("fresh");
    expect(await staleRead).toBe("stale");
    expect(await store.get(KEY.valueKey, z.string())).toBe("fresh");
  });
});
