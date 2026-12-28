import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { GenerationGuardedCache } from "#api/platform/cache/generation-guarded-cache";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  NudgeCountCachePort,
  ReceivedNudgeCounts,
} from "../../application/ports/nudge-count-cache.port.js";
import {
  NUDGE_COUNT_CACHE_TTL_MS,
  NudgeCountCacheKey,
} from "../cache/nudge-count-cache.keyspace.js";

const RECEIVED_COUNTS_SCHEMA = z.object({ total: z.number(), unread: z.number() });

function receivedKey(userId: UserId) {
  return {
    valueKey: NudgeCountCacheKey.received(userId.value),
    generationKey: NudgeCountCacheKey.receivedGeneration(userId.value),
  };
}

function sentKey(userId: UserId) {
  return {
    valueKey: NudgeCountCacheKey.sent(userId.value),
    generationKey: NudgeCountCacheKey.sentGeneration(userId.value),
  };
}

@Injectable()
export class NudgeCountCacheAdapter implements NudgeCountCachePort {
  readonly #cache: GenerationGuardedCache;

  constructor(cache: CacheStorePort) {
    this.#cache = new GenerationGuardedCache(cache, NUDGE_COUNT_CACHE_TTL_MS);
  }

  wrapReceivedCounts(
    userId: UserId,
    factory: () => Promise<ReceivedNudgeCounts>,
  ): Promise<ReceivedNudgeCounts> {
    return this.#cache.wrap({
      key: receivedKey(userId),
      schema: RECEIVED_COUNTS_SCHEMA,
      factory,
      ttlMs: NUDGE_COUNT_CACHE_TTL_MS,
    });
  }

  wrapSentCount(userId: UserId, factory: () => Promise<number>): Promise<number> {
    return this.#cache.wrap({
      key: sentKey(userId),
      schema: z.number(),
      factory,
      ttlMs: NUDGE_COUNT_CACHE_TTL_MS,
    });
  }

  invalidate(userIds: readonly UserId[]): Promise<void> {
    return this.#cache.invalidateMany(
      userIds.flatMap((userId) => [receivedKey(userId), sentKey(userId)]),
    );
  }
}
