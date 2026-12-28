import { randomUUID } from "node:crypto";

import { z } from "zod";

import { CacheSingleflight } from "./cache-singleflight.js";
import {
  type CacheStorePort,
  type CacheWrapRequest,
  type CacheWrapTtlMs,
  resolveWrapTtlMs,
} from "./cache-store.port.js";

export interface GenerationGuardedCacheKey {
  readonly valueKey: string;
  /** 무효화할 때마다 바뀌는 세대 키. 없으면 처음 세대다 */
  readonly generationKey: string;
}

export interface GenerationGuardedCacheWrapRequest<T> extends Omit<CacheWrapRequest<T>, "key"> {
  readonly key: GenerationGuardedCacheKey;
  readonly ttlMs: CacheWrapTtlMs<T>;
}

const INITIAL_GENERATION = "initial";

/**
 * 쓰기 커밋 전에 읽은 값을 커밋 뒤 무효화 다음에 다시 저장하지 않는 cache-aside.
 * 무효화는 세대를 먼저 바꾸고 값을 지운다. 미스는 factory 전에 세대를 읽어 두고 그대로일 때만 저장하며,
 * 확인과 저장 사이에 무효화가 끼면 저장한 뒤 다시 확인해 방금 쓴 값을 지운다.
 * 세대 TTL은 factory 한 번보다 충분히 길기만 하면 된다(만료되면 처음 세대로 읽어 저장을 건너뛴다).
 * 같은 세대에서 난 동시 미스는 factory를 한 번만 부른다.
 */
export class GenerationGuardedCache {
  readonly #store: Pick<CacheStorePort, "get" | "set" | "del" | "invalidate">;
  readonly #generationTtlMs: number;
  readonly #singleflight = new CacheSingleflight();

  constructor(
    store: Pick<CacheStorePort, "get" | "set" | "del" | "invalidate">,
    generationTtlMs: number,
  ) {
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

    const generation = await this.#generation(key);
    // 세대를 묶음 key에 넣어 무효화 뒤에 온 미스가 커밋 전에 시작한 factory 결과를 받지 않게 한다
    return this.#singleflight.coalesce(`${key.valueKey}@${generation}`, schema, () =>
      this.#loadAndStoreIfCurrent(key, generation, { factory, ttlMs }),
    );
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

  async #loadAndStoreIfCurrent<T>(
    key: GenerationGuardedCacheKey,
    generation: string,
    { factory, ttlMs }: Pick<CacheWrapRequest<T>, "factory" | "ttlMs">,
  ): Promise<T> {
    const value = await factory();
    if (value == null || (await this.#generation(key)) !== generation) {
      return value;
    }
    await this.#store.set(key.valueKey, value, resolveWrapTtlMs(ttlMs, value));
    if ((await this.#generation(key)) !== generation) {
      await this.#store.del(key.valueKey);
    }
    return value;
  }

  async #generation(key: GenerationGuardedCacheKey): Promise<string> {
    return (await this.#store.get(key.generationKey, z.string())) ?? INITIAL_GENERATION;
  }
}
