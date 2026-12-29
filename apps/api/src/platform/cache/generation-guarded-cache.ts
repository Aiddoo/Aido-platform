import { randomUUID } from "node:crypto";

import { CacheSingleflight } from "./cache-singleflight.js";
import {
  type CacheStorePort,
  type CacheWrapRequest,
  type CacheWrapTtlMs,
  type CacheWriteIfCurrent,
  resolveWrapTtlMs,
} from "./cache-store.port.js";

export type GenerationGuardedCacheKey = Pick<
  CacheWriteIfCurrent<unknown>,
  "valueKey" | "generationKey"
>;

export interface GenerationGuardedCacheWrapRequest<T> extends Omit<CacheWrapRequest<T>, "key"> {
  readonly key: GenerationGuardedCacheKey;
  readonly ttlMs: CacheWrapTtlMs<T>;
}

type GenerationStore = Pick<
  CacheStorePort,
  "get" | "getOrCreateGeneration" | "setIfCurrent" | "invalidate"
>;

export class GenerationGuardedCache {
  readonly #store: GenerationStore;
  readonly #generationTtlMs: number;
  readonly #singleflight = new CacheSingleflight();

  constructor(store: GenerationStore, generationTtlMs: number) {
    this.#store = store;
    this.#generationTtlMs = generationTtlMs;
  }

  async wrap<T>(request: GenerationGuardedCacheWrapRequest<T>): Promise<T> {
    const { key, schema, factory, ttlMs } = request;
    const cached = await this.#store.get(key.valueKey, schema);
    // oxlint-disable-next-line aido/no-strict-nullish -- undefined는 cache miss, null은 저장해 둔 값이다
    if (cached !== undefined) {
      return cached;
    }

    const generation = await this.#store.getOrCreateGeneration(
      key.generationKey,
      randomUUID(),
      this.#generationTtlMs,
    );
    if (generation == null) {
      return factory();
    }

    // 무효화가 끝난 요청은 커밋 전에 시작한 조회에 합류하면 안 된다.
    return this.#singleflight.coalesce(`${key.valueKey}@${generation}`, schema, async () => {
      const value = await factory();
      if (value != null) {
        await this.#store.setIfCurrent({
          ...key,
          expectedGeneration: generation,
          value,
          ttlMs: resolveWrapTtlMs(ttlMs, value),
        });
      }
      return value;
    });
  }

  invalidate(key: GenerationGuardedCacheKey): Promise<void> {
    return this.invalidateMany([key]);
  }

  async invalidateMany(keys: readonly GenerationGuardedCacheKey[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    const valueKeysByGenerationKey = new Map<string, Set<string>>();
    for (const { valueKey, generationKey } of keys) {
      valueKeysByGenerationKey.getOrInsertComputed(generationKey, () => new Set()).add(valueKey);
    }
    await this.#store.invalidate({
      valueKeysByGenerationKey,
      generation: randomUUID(),
      ttlMs: this.#generationTtlMs,
    });
  }
}
