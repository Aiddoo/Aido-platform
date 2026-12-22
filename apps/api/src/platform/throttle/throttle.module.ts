import { type DynamicModule, Module, type Provider } from "@nestjs/common";
import type { ConfigType } from "@nestjs/config";
import type { ThrottlerStorage } from "@nestjs/throttler";
import type { Redis } from "ioredis";

import { cacheConfig, selectSharedRedis } from "../config/cache.config.js";
import { REDIS_COMMAND_CLIENT } from "../redis/redis.constants.js";
import { RedisThrottlerStorage } from "./redis-throttler-storage.js";
import { THROTTLER_STORAGE } from "./throttle.constants.js";

@Module({})
export class ThrottleModule {
  static forRoot(): DynamicModule {
    const storageProvider: Provider = {
      provide: THROTTLER_STORAGE,
      useFactory: (
        cache: ConfigType<typeof cacheConfig>,
        redis?: Redis,
      ): ThrottlerStorage | undefined => {
        const shared = selectSharedRedis(cache, redis);
        // undefined면 @nestjs/throttler가 기본 메모리 저장소를 쓴다
        return shared == null ? undefined : new RedisThrottlerStorage(shared);
      },
      inject: [cacheConfig.KEY, { token: REDIS_COMMAND_CLIENT, optional: true }],
    };

    return {
      module: ThrottleModule,
      providers: [storageProvider],
      exports: [THROTTLER_STORAGE],
    };
  }
}
