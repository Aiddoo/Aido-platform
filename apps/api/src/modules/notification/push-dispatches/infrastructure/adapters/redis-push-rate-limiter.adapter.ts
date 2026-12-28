import { Logger } from "@nestjs/common";
import type { Redis, Result } from "ioredis";
import { z } from "zod";

import { RedisErrorLogSampler } from "#api/platform/redis/redis-error-log-sampler";
import { SECOND_MS } from "#api/shared/domain/time/time-units";

import type {
  EngagementPushRateLimitRequest,
  GeneralPushRateLimitRequest,
  PushRateLimitRequest,
  PushRateLimitReservation,
  PushRateLimiterPort,
} from "../../application/ports/push-rate-limiter.port.js";
import type { PushDispatchId } from "../../domain/push-dispatch-id.vo.js";
import { PUSH_RATE_LIMIT_POLICY } from "../../domain/push-rate-limit.constants.js";
import { PushRateLimiterKeys } from "./push-rate-limiter.keyspace.js";

const { GENERAL, ENGAGEMENT } = PUSH_RATE_LIMIT_POLICY;
const RESERVATION_TTL_MS = ENGAGEMENT.RETENTION_MS;
// Lua가 EXPIRE(초)로 거는 참여 유도 카운터 TTL이다
const ENGAGEMENT_KEY_TTL_SECONDS = ENGAGEMENT.RETENTION_MS / SECOND_MS;

declare module "ioredis" {
  interface RedisCommander<Context> {
    aidoReserveGeneralPush(
      key: string,
      reservationKey: string,
      nowMs: number,
      windowStartMs: number,
      limit: number,
      windowMs: number,
      reservationId: string,
      ttlMs: number,
    ): Result<unknown, Context>;
    aidoReserveEngagementPush(
      key: string,
      reservationKey: string,
      nowMs: number,
      minIntervalMs: number,
      limit: number,
      retentionSeconds: number,
      reservationId: string,
      ttlMs: number,
    ): Result<unknown, Context>;
    aidoReservePushBatch(
      keyCount: number,
      ...keysAndArguments: (string | number)[]
    ): Result<unknown, Context>;
  }
}

const SLIDING_WINDOW_SCRIPT = `
  local key = KEYS[1]
  local reservationKey = KEYS[2]
  local now = tonumber(ARGV[1])
  local windowStart = tonumber(ARGV[2])
  local limit = tonumber(ARGV[3])
  local windowMs = tonumber(ARGV[4])
  local reservationId = ARGV[5]
  local reservationTtl = tonumber(ARGV[6])

  -- 윈도우 밖 엔트리 제거
  redis.call("ZREMRANGEBYSCORE", key, "-inf", windowStart)

  if redis.call("EXISTS", reservationKey) == 1 or redis.call("ZSCORE", key, reservationId) then
    return 0
  end

  -- 현재 카운트 확인
  local count = redis.call("ZCARD", key)

  if count >= limit then
    return 1
  end

  redis.call("ZADD", key, now, reservationId)
  redis.call("PEXPIRE", key, windowMs)
  redis.call("SET", reservationKey, "1", "PX", reservationTtl)

  return 0
`;

const ENGAGEMENT_LIMIT_SCRIPT = `
  local key = KEYS[1]
  local reservationKey = KEYS[2]
  local now = tonumber(ARGV[1])
  local minInterval = tonumber(ARGV[2])
  local dailyMax = tonumber(ARGV[3])
  local ttlSeconds = tonumber(ARGV[4])
  local reservationId = ARGV[5]
  local reservationTtl = tonumber(ARGV[6])
  local reservationField = "reservation:" .. reservationId

  if redis.call("EXISTS", reservationKey) == 1 or
    redis.call("HEXISTS", key, reservationField) == 1 then
    return 0
  end
  local count = tonumber(redis.call("HGET", key, "count") or "0")
  local lastSentAt = tonumber(redis.call("HGET", key, "lastSentAt") or "0")

  if count >= dailyMax or (lastSentAt > 0 and now - lastSentAt < minInterval) then
    return 1
  end

  redis.call("HSET", key, "count", count + 1, "lastSentAt", now)
  redis.call("HSET", key, reservationField, now)
  redis.call("SET", reservationKey, "1", "PX", reservationTtl)
  redis.call("EXPIRE", key, ttlSeconds)
  return 0
`;

/** 일반 제한과 참여 유도 제한을 입력 순서대로 한 번에 예약하는 원자적 스크립트. */
const BATCH_LIMIT_SCRIPT = `
  local now = tonumber(ARGV[1])
  local windowStart = tonumber(ARGV[2])
  local generalMax = tonumber(ARGV[3])
  local windowMs = tonumber(ARGV[4])
  local minInterval = tonumber(ARGV[5])
  local dailyMax = tonumber(ARGV[6])
  local engagementTtl = tonumber(ARGV[7])
  local reservationTtl = tonumber(ARGV[8])
  local requestCount = #KEYS / 4
  local results = {}

  for i = 1, requestCount do
    local generalKey = KEYS[(i - 1) * 4 + 1]
    local engagementKey = KEYS[(i - 1) * 4 + 2]
    local generalReservationKey = KEYS[(i - 1) * 4 + 3]
    local engagementReservationKey = KEYS[(i - 1) * 4 + 4]
    local isEngagement = ARGV[8 + i] == "1"
    local reservationId = ARGV[8 + requestCount + i]
    local reservationField = "reservation:" .. reservationId
    local limited = false
    local generalReserved = false
    local engagementReserved = false
    local engagementCount = 0

    redis.call("ZREMRANGEBYSCORE", generalKey, "-inf", windowStart)
    if redis.call("EXISTS", generalReservationKey) == 1 or
      redis.call("ZSCORE", generalKey, reservationId) then
      generalReserved = true
    end
    if isEngagement and (
      redis.call("EXISTS", engagementReservationKey) == 1 or
      redis.call("HEXISTS", engagementKey, reservationField) == 1
    ) then
      engagementReserved = true
    end
    if not generalReserved and redis.call("ZCARD", generalKey) >= generalMax then
      limited = true
    end

    if not limited and isEngagement and not engagementReserved then
      engagementCount = tonumber(redis.call("HGET", engagementKey, "count") or "0")
      local lastSentAt = tonumber(redis.call("HGET", engagementKey, "lastSentAt") or "0")
      if engagementCount >= dailyMax or (lastSentAt > 0 and now - lastSentAt < minInterval) then
        limited = true
      end
    end

    if not limited then
      if not generalReserved then
        redis.call("ZADD", generalKey, now, reservationId)
        redis.call("PEXPIRE", generalKey, windowMs)
        redis.call("SET", generalReservationKey, "1", "PX", reservationTtl)
      end
      if isEngagement and not engagementReserved then
        redis.call("HSET", engagementKey, "count", engagementCount + 1, "lastSentAt", now)
        redis.call("HSET", engagementKey, reservationField, now)
        redis.call("SET", engagementReservationKey, "1", "PX", reservationTtl)
        redis.call("EXPIRE", engagementKey, engagementTtl)
      end
    end

    results[i] = limited and 1 or 0
  end

  return results
`;

const reservationSchema = z
  .literal([0, 1])
  .transform((limited): PushRateLimitReservation => (limited === 1 ? "limited" : "reserved"));
const batchReservationSchema = z.array(reservationSchema);

export class RedisPushRateLimiterAdapter implements PushRateLimiterPort {
  readonly #logger = new Logger(RedisPushRateLimiterAdapter.name);
  readonly #redis: Redis;
  readonly #errorSampler = new RedisErrorLogSampler(this.#logger);

  constructor(redis: Redis) {
    redis.defineCommand("aidoReserveGeneralPush", { numberOfKeys: 2, lua: SLIDING_WINDOW_SCRIPT });
    redis.defineCommand("aidoReserveEngagementPush", {
      numberOfKeys: 2,
      lua: ENGAGEMENT_LIMIT_SCRIPT,
    });
    redis.defineCommand("aidoReservePushBatch", { lua: BATCH_LIMIT_SCRIPT });
    this.#redis = redis;
  }

  async reserveGeneral(request: GeneralPushRateLimitRequest): Promise<PushRateLimitReservation> {
    return this.#reserveGeneral(request.userId.value, this.#reservationId(request.dispatchId));
  }

  async reserveEngagement(
    request: EngagementPushRateLimitRequest,
  ): Promise<PushRateLimitReservation> {
    return this.#reserveEngagement(
      request.userId.value,
      request.localDate,
      this.#reservationId(request.dispatchId),
    );
  }

  async reserveBatch(
    requests: readonly PushRateLimitRequest[],
  ): Promise<readonly PushRateLimitReservation[]> {
    if (requests.length === 0) {
      return [];
    }

    const now = Date.now();
    const reservationIds: string[] = [];
    const keys: string[] = [];
    const engagementFlags: number[] = [];
    for (const [index, request] of requests.entries()) {
      const reservationId = this.#reservationId(request.dispatchId);
      reservationIds.push(reservationId);
      engagementFlags.push(request.engagementLocalDate ? 1 : 0);
      keys.push(
        PushRateLimiterKeys.general(request.userId.value),
        request.engagementLocalDate
          ? PushRateLimiterKeys.engagement(request.userId.value, request.engagementLocalDate)
          : PushRateLimiterKeys.engagementPlaceholder(index),
        PushRateLimiterKeys.generalReservation(request.userId.value, reservationId),
        PushRateLimiterKeys.engagementReservation(request.userId.value, reservationId),
      );
    }

    try {
      const result = await this.#redis.aidoReservePushBatch(
        keys.length,
        ...keys,
        now,
        now - GENERAL.WINDOW_MS,
        GENERAL.MAX,
        GENERAL.WINDOW_MS,
        ENGAGEMENT.MIN_INTERVAL_MS,
        ENGAGEMENT.DAILY_MAX,
        ENGAGEMENT_KEY_TTL_SECONDS,
        RESERVATION_TTL_MS,
        ...engagementFlags,
        ...reservationIds,
      );
      const reservations = batchReservationSchema.parse(result);
      if (reservations.length !== requests.length) {
        throw new Error("Unexpected Redis push reservation count");
      }
      return reservations;
    } catch (error) {
      this.#errorSampler.warn("PUSH_BATCH_RATE_LIMIT", error);
      return requests.map(() => "reserved");
    }
  }

  async #reserveGeneral(userId: string, reservationId: string): Promise<PushRateLimitReservation> {
    const key = PushRateLimiterKeys.general(userId);
    const reservationKey = PushRateLimiterKeys.generalReservation(userId, reservationId);
    const now = Date.now();
    const windowStart = now - GENERAL.WINDOW_MS;

    try {
      const result = await this.#redis.aidoReserveGeneralPush(
        key,
        reservationKey,
        now,
        windowStart,
        GENERAL.MAX,
        GENERAL.WINDOW_MS,
        reservationId,
        RESERVATION_TTL_MS,
      );

      return reservationSchema.parse(result);
    } catch (error) {
      this.#errorSampler.warn("PUSH_RATE_LIMIT", error);
      // fail-open: Redis 장애 시 발송 허용
      return "reserved";
    }
  }

  async #reserveEngagement(
    userId: string,
    localDate: string,
    reservationId: string,
  ): Promise<PushRateLimitReservation> {
    const key = PushRateLimiterKeys.engagement(userId, localDate);
    const reservationKey = PushRateLimiterKeys.engagementReservation(userId, reservationId);
    try {
      const result = await this.#redis.aidoReserveEngagementPush(
        key,
        reservationKey,
        Date.now(),
        ENGAGEMENT.MIN_INTERVAL_MS,
        ENGAGEMENT.DAILY_MAX,
        ENGAGEMENT_KEY_TTL_SECONDS,
        reservationId,
        RESERVATION_TTL_MS,
      );
      return reservationSchema.parse(result);
    } catch (error) {
      this.#errorSampler.warn("PUSH_ENGAGEMENT_LIMIT", error);
      return "reserved";
    }
  }

  #reservationId(dispatchId: PushDispatchId): string {
    return `push-dispatch-${dispatchId.value}`;
  }
}
