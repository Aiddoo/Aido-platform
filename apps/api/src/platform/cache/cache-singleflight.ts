import pMemoize from "p-memoize";

import {
  type CacheStorePort,
  type CacheValueSchema,
  type CacheWrapRequest,
  resolveWrapTtlMs,
} from "./cache-store.port.js";

export class CacheSingleflight {
  readonly #load = pMemoize(
    async <T>(_key: string, factory: () => Promise<T>) => ({ factory, value: await factory() }),
    { cache: false },
  );

  async wrap<T>(
    store: Pick<CacheStorePort, "get" | "set">,
    { key, schema, factory, ttlMs }: CacheWrapRequest<T>,
  ): Promise<T> {
    const cached = await store.get(key, schema);
    // oxlint-disable-next-line aido/no-strict-nullish -- undefined는 cache miss, null은 저장해 둔 값이다
    if (cached !== undefined) {
      return cached;
    }

    return this.coalesce(key, schema, async () => {
      const value = await factory();
      if (value != null) {
        await store.set(key, value, resolveWrapTtlMs(ttlMs, value));
      }
      return value;
    });
  }

  async coalesce<T>(key: string, schema: CacheValueSchema<T>, load: () => Promise<T>): Promise<T> {
    const { factory, value } = await this.#load(key, load);
    // 다른 호출의 결과를 받을 때만 소비자의 스키마로 확인한다.
    return factory === load ? value : schema.parse(value);
  }
}
