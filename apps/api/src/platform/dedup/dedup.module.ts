import { type DynamicModule, Global, Module, type Provider } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import type { Redis } from "ioredis";

import { cacheConfig, selectSharedRedis } from "../config/cache.config.js";
import { REDIS_COMMAND_CLIENT } from "../redis/redis.constants.js";
import { InMemoryDedupAdapter } from "./adapters/in-memory-dedup.adapter.js";
import { RedisDedupAdapter } from "./adapters/redis-dedup.adapter.js";
import { DedupProviderPort } from "./dedup-provider.port.js";

@Global()
@Module({})
export class DedupModule {
  // 캐시와 같은 저장소를 쓰도록 따로 설정을 두지 않고 CACHE_TYPE을 따른다
  static forRoot(): DynamicModule {
    const dedupProvider: Provider = {
      provide: DedupProviderPort,
      useFactory: (cache: ConfigType<typeof cacheConfig>, redis?: Redis): DedupProviderPort => {
        const shared = selectSharedRedis(cache, redis);
        return shared == null ? new InMemoryDedupAdapter() : new RedisDedupAdapter(shared);
      },
      inject: [cacheConfig.KEY, { token: REDIS_COMMAND_CLIENT, optional: true }],
    };

    return {
      module: DedupModule,
      providers: [dedupProvider],
      exports: [DedupProviderPort],
    };
  }
}
