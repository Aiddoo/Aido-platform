import { Logger } from "@nestjs/common";
import { attempt, chunk } from "es-toolkit";
import type { Redis, Result } from "ioredis";

import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";

import { RedisErrorLogSampler } from "../../redis/redis-error-log-sampler.js";
import { CacheSingleflight } from "../cache-singleflight.js";
import {
  cacheGenerationSchema,
  type CacheInvalidation,
  type CacheStats,
  CacheStorePort,
  type CacheValueSchema,
  type CacheWrapRequest,
  type CacheWriteIfCurrent,
} from "../cache-store.port.js";

declare module "ioredis" {
  interface RedisCommander<Context> {
    aidoSetCacheIfCurrent(
      generationKey: string,
      valueKey: string,
      expectedGeneration: string,
      value: string,
      ttlMs: number,
    ): Result<unknown, Context>;
  }
}

const SET_IF_CURRENT_SCRIPT = `
  if redis.call("GET", KEYS[1]) ~= ARGV[1] then
    return 0
  end
  redis.call("SET", KEYS[2], ARGV[2], "PX", ARGV[3])
  return 1
`;

const KEY_PREFIX = "cache:";
// 캠페인 수신자 한 페이지씩 보낸다. 더 큰 정리 작업이 다른 Redis 명령을 오래 막지 않게 한다.
const GENERATIONS_PER_TRANSACTION = 500;

/**
 * Redis·Valkey 캐시. 값은 JSON 문자열로 `cache:` 아래에 둔다.
 * 장애는 fail-open이고 오류 로그는 RedisErrorLogSampler로 시간 창마다 한 번만 남긴다.
 */
export class RedisCacheStore extends CacheStorePort {
  readonly #logger = new Logger(RedisCacheStore.name);
  readonly #redis: Redis;
  readonly #defaultTtlMs: number;
  readonly #errorSampler: RedisErrorLogSampler;
  readonly #singleflight = new CacheSingleflight();
  #hits = 0;
  #misses = 0;

  constructor(redis: Redis, defaultTtlMs: number, errorSampler?: RedisErrorLogSampler) {
    super();
    redis.defineCommand("aidoSetCacheIfCurrent", { numberOfKeys: 2, lua: SET_IF_CURRENT_SCRIPT });
    this.#redis = redis;
    this.#defaultTtlMs = defaultTtlMs;
    this.#errorSampler = errorSampler ?? new RedisErrorLogSampler(this.#logger);
    this.#logger.log({ event: PlatformLogEvent.CACHE_INITIALIZED, provider: "redis" });
  }

  get<T>(key: string, schema: CacheValueSchema<T>): Promise<T | undefined> {
    return this.#failOpen(
      "GET",
      async () => this.#decode(key, await this.#redis.get(KEY_PREFIX + key), schema),
      undefined,
    );
  }

  async set<T>(key: string, value: T, ttlMs: number = this.#defaultTtlMs): Promise<void> {
    if (ttlMs <= 0) {
      return;
    }
    await this.#failOpen(
      "SET",
      async () => {
        await this.#redis.set(KEY_PREFIX + key, JSON.stringify(value), "PX", ttlMs);
      },
      undefined,
    );
  }

  async del(key: string): Promise<void> {
    await this.#failOpen(
      "DEL",
      async () => {
        await this.#redis.del(KEY_PREFIX + key);
      },
      undefined,
    );
  }

  async getOrCreateGeneration(
    key: string,
    candidate: string,
    ttlMs: number,
  ): Promise<string | undefined> {
    if (ttlMs <= 0) {
      return undefined;
    }
    return this.#failOpen(
      "GET_OR_CREATE_GENERATION",
      async () => {
        const previous = await this.#redis.set(
          KEY_PREFIX + key,
          JSON.stringify(candidate),
          "PX",
          ttlMs,
          "NX",
          "GET",
        );
        return previous == null ? candidate : cacheGenerationSchema.parse(JSON.parse(previous));
      },
      undefined,
    );
  }

  async setIfCurrent<T>({
    valueKey,
    generationKey,
    expectedGeneration,
    value,
    ttlMs,
  }: CacheWriteIfCurrent<T>): Promise<boolean> {
    if (ttlMs <= 0) {
      return false;
    }
    return this.#failOpen(
      "SET_IF_CURRENT",
      async () => {
        const stored = await this.#redis.aidoSetCacheIfCurrent(
          KEY_PREFIX + generationKey,
          KEY_PREFIX + valueKey,
          JSON.stringify(expectedGeneration),
          JSON.stringify(value),
          ttlMs,
        );
        return stored === 1;
      },
      false,
    );
  }

  async invalidate({
    valueKeysByGenerationKey,
    generation,
    ttlMs,
  }: CacheInvalidation): Promise<void> {
    const encoded = JSON.stringify(generation);
    for (const groups of chunk([...valueKeysByGenerationKey], GENERATIONS_PER_TRANSACTION)) {
      await this.#failOpen(
        "MULTI",
        async () => {
          const transaction = this.#redis.multi();
          const keysToDelete: string[] = [];
          for (const [key, valueKeys] of groups) {
            if (ttlMs > 0) {
              transaction.set(KEY_PREFIX + key, encoded, "PX", ttlMs);
            } else {
              keysToDelete.push(KEY_PREFIX + key);
            }
            for (const valueKey of valueKeys) {
              keysToDelete.push(KEY_PREFIX + valueKey);
            }
          }
          if (keysToDelete.length > 0) {
            transaction.del(...keysToDelete);
          }
          const replies = await transaction.exec();
          if (replies == null) {
            throw new Error("Cache invalidation transaction aborted");
          }
          for (const [error] of replies) {
            if (error != null) {
              throw error;
            }
          }
        },
        undefined,
      );
    }
  }

  async mget<T>(keys: readonly string[], schema: CacheValueSchema<T>): Promise<(T | undefined)[]> {
    if (keys.length === 0) {
      return [];
    }
    return this.#failOpen(
      "MGET",
      async () => {
        const values = await this.#redis.mget(...keys.map((key) => KEY_PREFIX + key));
        return keys.map((key, index) => this.#decode(key, values[index] ?? null, schema));
      },
      keys.map(() => undefined),
    );
  }

  wrap<T>(request: CacheWrapRequest<T>): Promise<T> {
    return this.#singleflight.wrap(this, request);
  }

  has(key: string): Promise<boolean> {
    return this.#failOpen(
      "EXISTS",
      async () => (await this.#redis.exists(KEY_PREFIX + key)) === 1,
      false,
    );
  }

  getStats(): CacheStats {
    return { hits: this.#hits, misses: this.#misses, keys: -1 };
  }

  #decode<T>(key: string, data: string | null, schema: CacheValueSchema<T>): T | undefined {
    if (data == null) {
      this.#misses++;
      return undefined;
    }
    // 손상된 한 키 때문에 같은 MGET의 다른 사용자까지 DB를 다시 읽지 않는다.
    const [, parsed] = attempt(() => schema.safeParse(JSON.parse(data)));
    if (!parsed?.success) {
      this.#misses++;
      this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_READ, key, result: "invalid" });
      return undefined;
    }
    this.#hits++;
    return parsed.data;
  }

  async #failOpen<T>(operation: string, action: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await action();
    } catch (error) {
      this.#errorSampler.warn(operation, error);
      return fallback;
    }
  }
}
