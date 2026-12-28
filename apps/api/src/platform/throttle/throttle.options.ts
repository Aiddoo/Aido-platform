import type { ConfigType } from "@nestjs/config";
import type { ThrottlerAsyncOptions } from "@nestjs/throttler";
import type { Redis } from "ioredis";

import { cacheConfig, selectSharedRedis } from "../config/cache.config.js";
import { throttleConfig } from "../config/throttle.config.js";
import { REDIS_COMMAND_CLIENT } from "../redis/redis.constants.js";
import { DAILY_THROTTLER_OPTIONS } from "./rate-limits.js";
import { RedisThrottlerStorage } from "./redis-throttler-storage.js";

export const THROTTLER_OPTIONS = {
  inject: [throttleConfig.KEY, cacheConfig.KEY, { token: REDIS_COMMAND_CLIENT, optional: true }],
  useFactory: (
    config: ConfigType<typeof throttleConfig>,
    cache: ConfigType<typeof cacheConfig>,
    redis?: Redis,
  ) => {
    const shared = selectSharedRedis(cache, redis);
    return {
      throttlers: [{ ttl: config.ttlMs, limit: config.limit }, DAILY_THROTTLER_OPTIONS],
      ...(shared != null && { storage: new RedisThrottlerStorage(shared) }),
    };
  },
} satisfies ThrottlerAsyncOptions;
