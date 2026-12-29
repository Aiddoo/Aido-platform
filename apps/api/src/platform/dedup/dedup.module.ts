import { Global, Module } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import type { Redis } from "ioredis";

import { cacheConfig, selectSharedRedis } from "../config/cache.config.js";
import { REDIS_COMMAND_CLIENT } from "../redis/redis.constants.js";
import { InMemoryDedupAdapter } from "./adapters/in-memory-dedup.adapter.js";
import { RedisDedupAdapter } from "./adapters/redis-dedup.adapter.js";
import { DedupProviderPort } from "./dedup-provider.port.js";

@Global()
@Module({
  providers: [
    {
      provide: DedupProviderPort,
      useFactory: (
        cache: ConfigType<typeof cacheConfig>,
        redis?: Redis | null,
      ): DedupProviderPort => {
        const shared = selectSharedRedis(cache, redis);
        return shared == null ? new InMemoryDedupAdapter() : new RedisDedupAdapter(shared);
      },
      inject: [cacheConfig.KEY, { token: REDIS_COMMAND_CLIENT, optional: true }],
    },
  ],
  exports: [DedupProviderPort],
})
export class DedupModule {}
