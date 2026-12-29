import { Logger } from "@nestjs/common";
import { LRUCache } from "lru-cache";

import { PlatformLogEvent } from "#api/platform/logging/platform.log-events";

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

/** lru-cache는 null·undefined 값을 담지 못해 한 겹 감싼다. */
interface StoredValue {
  readonly value: unknown;
}

/** 프로세스 안 캐시. 크기 상한(`max`)과 TTL은 lru-cache가 지키고, 만료 항목은 읽을 때 지운다. */
export class InMemoryCacheStore extends CacheStorePort {
  readonly #logger = new Logger(InMemoryCacheStore.name);
  readonly #entries: LRUCache<string, StoredValue>;
  readonly #defaultTtlMs: number;
  readonly #singleflight = new CacheSingleflight();
  #hits = 0;
  #misses = 0;

  constructor(options: {
    readonly defaultTtlMs: number;
    readonly maxItems: number;
    // 테스트가 UseCase와 같은 FixedClock으로 만료를 옮길 때 넘긴다
    readonly nowMs?: () => number;
  }) {
    super();
    this.#defaultTtlMs = options.defaultTtlMs;
    this.#entries = new LRUCache({
      max: options.maxItems,
      ttl: options.defaultTtlMs,
      perf: { now: options.nowMs ?? (() => Date.now()) },
      // 시각을 타이머로 잠깐 캐시하지 않아 만료 판정이 매번 현재 시각을 본다
      ttlResolution: 0,
    });
  }

  async get<T>(key: string, schema: CacheValueSchema<T>): Promise<T | undefined> {
    const stored = this.#entries.get(key);
    if (stored == null) {
      this.#misses++;
      this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_READ, key, result: "miss" });
      return undefined;
    }
    const parsed = schema.safeParse(stored.value);
    if (!parsed.success) {
      this.#entries.delete(key);
      this.#misses++;
      this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_READ, key, result: "invalid" });
      return undefined;
    }
    this.#hits++;
    this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_READ, key, result: "hit" });
    return parsed.data;
  }

  async set<T>(key: string, value: T, ttlMs: number = this.#defaultTtlMs): Promise<void> {
    this.#write(key, value, ttlMs);
  }

  async del(key: string): Promise<void> {
    if (this.#entries.delete(key)) {
      this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_DELETED, key });
    }
  }

  async getOrCreateGeneration(
    key: string,
    candidate: string,
    ttlMs: number,
  ): Promise<string | undefined> {
    if (ttlMs <= 0) {
      return undefined;
    }
    const entry = this.#entries.get(key);
    if (entry != null) {
      return cacheGenerationSchema.safeParse(entry.value).data;
    }
    this.#entries.set(key, { value: candidate }, { ttl: ttlMs });
    return candidate;
  }

  async setIfCurrent<T>({
    valueKey,
    generationKey,
    expectedGeneration,
    value,
    ttlMs,
  }: CacheWriteIfCurrent<T>): Promise<boolean> {
    if (this.#entries.get(generationKey)?.value !== expectedGeneration) {
      return false;
    }
    return this.#write(valueKey, value, ttlMs);
  }

  async invalidate({
    valueKeysByGenerationKey,
    generation,
    ttlMs,
  }: CacheInvalidation): Promise<void> {
    for (const [key, valueKeys] of valueKeysByGenerationKey) {
      for (const valueKey of valueKeys) {
        this.#entries.delete(valueKey);
      }
      if (ttlMs > 0) {
        this.#entries.set(key, { value: generation }, { ttl: ttlMs });
      } else {
        this.#entries.delete(key);
      }
    }
  }

  async mget<T>(keys: readonly string[], schema: CacheValueSchema<T>): Promise<(T | undefined)[]> {
    return Promise.all(keys.map((key) => this.get(key, schema)));
  }

  wrap<T>(request: CacheWrapRequest<T>): Promise<T> {
    return this.#singleflight.wrap(this, request);
  }

  async has(key: string): Promise<boolean> {
    return this.#entries.has(key);
  }

  getStats(): CacheStats {
    return { hits: this.#hits, misses: this.#misses, keys: this.#entries.size };
  }

  #write(key: string, value: unknown, ttlMs: number): boolean {
    if (ttlMs <= 0) {
      this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_SKIPPED, key, ttlMs });
      return false;
    }
    this.#entries.set(key, { value }, { ttl: ttlMs });
    this.#logger.debug({ event: PlatformLogEvent.CACHE_ENTRY_WRITTEN, key, ttlMs });
    return true;
  }
}
