import { Global, Module } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import type { Redis } from "ioredis";

import { cacheConfig, selectSharedRedis } from "../config/cache.config.js";
import { REDIS_COMMAND_CLIENT } from "../redis/redis.constants.js";
import { InMemoryCacheStore } from "./adapters/in-memory-cache.store.js";
import { RedisCacheStore } from "./adapters/redis-cache.store.js";
import { CacheStorePort } from "./cache-store.port.js";

@Global()
@Module({
  providers: [
    {
      provide: CacheStorePort,
      useFactory: (cache: ConfigType<typeof cacheConfig>, redis?: Redis | null): CacheStorePort => {
        const shared = selectSharedRedis(cache, redis);
        return shared == null
          ? new InMemoryCacheStore({ defaultTtlMs: cache.defaultTtlMs, maxItems: cache.maxItems })
          : new RedisCacheStore(shared, cache.defaultTtlMs);
      },
      inject: [cacheConfig.KEY, { token: REDIS_COMMAND_CLIENT, optional: true }],
    },
  ],
  exports: [CacheStorePort],
})
export class CacheModule {}
