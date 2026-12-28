import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import type { CacheStorePort } from "#api/platform/cache/cache-store.port";

/**
 * 모든 CacheStorePort 구현(in-memory, Redis, Valkey)이 통과해야 하는 계약.
 * 구현을 바꿔도 소비처가 그대로 동작한다는 증거라 새 저장소는 이 suite를 함께 돌린다.
 */
export function describeCacheStoreContract(context: {
  readonly name: string;
  /** 앞 테스트의 값이 없는 빈 저장소를 돌려준다 */
  readonly createStore: () => CacheStorePort | Promise<CacheStorePort>;
}): void {
  describe(`CacheStorePort 계약 — ${context.name}`, () => {
    let cache: CacheStorePort;

    beforeEach(async () => {
      cache = await context.createStore();
    });

    it("set한 값을 get으로 읽는다", async () => {
      // Given
      const value = { foo: "bar", count: 3 };

      // When
      await cache.set("contract:key", value);

      // Then
      expect(await cache.get("contract:key", z.unknown())).toEqual(value);
    });

    it("스키마와 다른 값은 미스로 취급한다", async () => {
      // Given
      // 이전 배포가 다른 모양으로 남긴 값
      await cache.set("contract:key", { count: "3" });

      // When
      const result = await cache.get("contract:key", z.object({ count: z.number() }));

      // Then
      expect(result).toBeUndefined();
    });

    it("날짜는 스키마의 coerce로 Date를 복원한다", async () => {
      // Given
      const savedAt = new Date("2026-10-26T00:00:00.000Z");
      await cache.set("contract:key", { savedAt });

      // When
      const result = await cache.get("contract:key", z.object({ savedAt: z.coerce.date() }));

      // Then
      expect(result).toEqual({ savedAt });
    });

    it("has는 키가 있는지 알려 준다", async () => {
      // Given
      await cache.set("contract:key", "value");

      // When
      const existing = await cache.has("contract:key");
      const missing = await cache.has("contract:missing");

      // Then
      expect(existing).toBe(true);
      expect(missing).toBe(false);
    });

    it("없는 키와 지운 키는 undefined다", async () => {
      // Given
      await cache.set("contract:key", "value");

      // When
      await cache.del("contract:key");

      // Then
      expect(await cache.get("contract:key", z.unknown())).toBeUndefined();
      expect(await cache.get("contract:missing", z.unknown())).toBeUndefined();
    });

    it("TTL이 0이면 저장하지 않는다", async () => {
      // When
      await cache.set("contract:zero", "value", 0);

      // Then
      expect(await cache.has("contract:zero")).toBe(false);
    });

    it("TTL이 지나면 값이 사라진다", async () => {
      // Given
      await cache.set("contract:short", "value", 50);

      // When
      const hasShort = () => cache.has("contract:short");

      // Then
      await expect.poll(hasShort, { timeout: 2000, interval: 25 }).toBe(false);
      expect(await cache.get("contract:short", z.unknown())).toBeUndefined();
    });

    it("같은 세대의 모든 값을 함께 비우고 다른 세대의 값은 남긴다", async () => {
      // Given
      const keys = ["inbox:old", "inbox:new", "profile", "untouched"];
      await Promise.all(keys.map((key) => cache.set(key, 3)));

      // When
      await cache.invalidate({
        valueKeysByGenerationKey: new Map([
          ["inbox:gen", new Set(["inbox:old", "inbox:new"])],
          ["profile:gen", new Set(["profile"])],
        ]),
        generation: "next",
        ttlMs: 60_000,
      });

      // Then
      expect(await cache.mget(keys, z.number())).toEqual([undefined, undefined, undefined, 3]);
      expect(await cache.mget(["inbox:gen", "profile:gen"], z.string())).toEqual(["next", "next"]);
    });

    it("set한 여러 값을 mget으로 읽고 없는 키는 undefined로 채운다", async () => {
      // Given
      await cache.set("contract:a", 1);
      await cache.set("contract:b", 2, 60_000);

      // When
      const result = await cache.mget(["contract:a", "contract:missing", "contract:b"], z.number());

      // Then
      expect(result).toEqual([1, undefined, 2]);
      expect(await cache.mget([], z.number())).toEqual([]);
    });

    it("wrap은 미스에서만 factory를 부르고 결과를 저장한다", async () => {
      // Given
      let calls = 0;
      const factory = async () => {
        calls++;
        return "fresh";
      };

      // When
      const first = await cache.wrap({ key: "contract:wrap", schema: z.string(), factory });
      const second = await cache.wrap({ key: "contract:wrap", schema: z.string(), factory });

      // Then
      expect([first, second]).toEqual(["fresh", "fresh"]);
      expect(calls).toBe(1);
    });

    it("같은 key의 동시 미스는 factory를 한 번만 부른다", async () => {
      // Given
      let calls = 0;
      const factory = async () => {
        calls++;
        await sleep(20);
        return 7;
      };

      // When
      const results = await Promise.all([
        cache.wrap({ key: "contract:flight", schema: z.number(), factory }),
        cache.wrap({ key: "contract:flight", schema: z.number(), factory }),
      ]);

      // Then
      expect(results).toEqual([7, 7]);
      expect(calls).toBe(1);
    });

    it("wrap의 TTL이 함수면 factory 결과로 보관 시간을 정한다", async () => {
      // Given
      // 짧은 값은 0.05초, 긴 값은 1시간
      const ttlOf = (value: string) => (value.length < 5 ? 50 : 3_600_000);

      // When
      await cache.wrap({
        key: "contract:wrap-short",
        schema: z.string(),
        factory: async () => "rain",
        ttlMs: ttlOf,
      });
      await cache.wrap({
        key: "contract:wrap-long",
        schema: z.string(),
        factory: async () => "sunny",
        ttlMs: ttlOf,
      });

      // Then
      await expect
        .poll(() => cache.has("contract:wrap-short"), { timeout: 2000, interval: 25 })
        .toBe(false);
      expect(await cache.has("contract:wrap-long")).toBe(true);
    });
  });
}
