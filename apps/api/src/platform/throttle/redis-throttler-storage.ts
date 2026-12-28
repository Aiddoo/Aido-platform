import { Logger } from "@nestjs/common";
import type { ThrottlerStorage } from "@nestjs/throttler";
import type { Redis, Result } from "ioredis";
import { z } from "zod";

import { SECOND_MS } from "#api/shared/domain/time/time-units";

import { RedisErrorLogSampler } from "../redis/redis-error-log-sampler.js";

/** @nestjs/throttler가 record 타입을 공개 export하지 않아 공개 인터페이스에서 파생한다. */
type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage["increment"]>>;

declare module "ioredis" {
  interface RedisCommander<Context> {
    aidoIncrementThrottle(
      hitKey: string,
      blockKey: string,
      ttlMs: number,
      limit: number,
      blockDurationMs: number,
    ): Result<unknown, Context>;
  }
}

const THROTTLE_INCREMENT_SCRIPT = `
  local hitKey = KEYS[1]
  local blockKey = KEYS[2]
  local ttl = tonumber(ARGV[1])
  local limit = tonumber(ARGV[2])
  local blockDuration = tonumber(ARGV[3])

  local blockTTL = redis.call("PTTL", blockKey)
  if blockTTL > 0 then
    local totalHits = tonumber(redis.call("GET", hitKey) or "0")
    return {totalHits, 0, 1, blockTTL}
  end

  local totalHits = redis.call("INCR", hitKey)
  if totalHits == 1 then
    redis.call("PEXPIRE", hitKey, ttl)
  end

  local pttl = redis.call("PTTL", hitKey)
  if pttl < 0 then
    redis.call("PEXPIRE", hitKey, ttl)
    pttl = ttl
  end

  if totalHits > limit and blockDuration > 0 then
    redis.call("SET", blockKey, "1", "PX", blockDuration)
    return {totalHits, pttl, 1, blockDuration}
  end

  return {totalHits, pttl, 0, 0}
`;

const throttleResultSchema = z.tuple([
  z.int().nonnegative(),
  z.int().nonnegative(),
  z.literal([0, 1]),
  z.int().nonnegative(),
]);

function parseThrottleResult(raw: unknown): ThrottlerStorageRecord {
  const [totalHits, timeToExpireMs, isBlocked, timeToBlockExpireMs] =
    throttleResultSchema.parse(raw);

  // @nestjs/throttler는 두 값을 초로 받아 X-RateLimit-Reset·Retry-After 헤더에 그대로 쓴다(기본 in-memory 저장소와 같게)
  return {
    totalHits,
    timeToExpire: Math.ceil(timeToExpireMs / SECOND_MS),
    isBlocked: isBlocked === 1,
    timeToBlockExpire: Math.ceil(timeToBlockExpireMs / SECOND_MS),
  };
}

export class RedisThrottlerStorage implements ThrottlerStorage {
  readonly #logger = new Logger(RedisThrottlerStorage.name);
  readonly #errorSampler = new RedisErrorLogSampler(this.#logger);
  readonly #redis: Redis;

  constructor(redis: Redis) {
    redis.defineCommand("aidoIncrementThrottle", {
      numberOfKeys: 2,
      lua: THROTTLE_INCREMENT_SCRIPT,
    });
    this.#redis = redis;
  }

  // 인자 다섯은 @nestjs/throttler ThrottlerStorage가 정한 순서라 그 타입을 그대로 받는다
  async increment(
    ...[key, ttl, limit, blockDuration, throttlerName]: Parameters<ThrottlerStorage["increment"]>
  ): Promise<ThrottlerStorageRecord> {
    const hitKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `${hitKey}:blocked`;

    try {
      const raw = await this.#redis.aidoIncrementThrottle(
        hitKey,
        blockKey,
        ttl,
        limit,
        blockDuration,
      );

      return parseThrottleResult(raw);
    } catch (error) {
      this.#errorSampler.warn("THROTTLE_INCREMENT", error);

      // fail-open: Redis 장애 시 요청 허용
      return {
        totalHits: 0,
        timeToExpire: 0,
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }
  }
}
