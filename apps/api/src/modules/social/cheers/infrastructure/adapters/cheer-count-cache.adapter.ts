import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { GenerationGuardedCache } from "#api/platform/cache/generation-guarded-cache";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  CheerCountCachePort,
  ReceivedCheerCounts,
} from "../../application/ports/cheer-count-cache.port.js";
import {
  CHEER_COUNT_CACHE_TTL_MS,
  CheerCountCacheKey,
} from "../cache/cheer-count-cache.keyspace.js";

const RECEIVED_COUNTS_SCHEMA = z.object({ total: z.number(), unread: z.number() });

function receivedKey(userId: UserId) {
  return {
    valueKey: CheerCountCacheKey.received(userId.value),
    generationKey: CheerCountCacheKey.receivedGeneration(userId.value),
  };
}

function sentKey(userId: UserId) {
  return {
    valueKey: CheerCountCacheKey.sent(userId.value),
    generationKey: CheerCountCacheKey.sentGeneration(userId.value),
  };
}

@Injectable()
export class CheerCountCacheAdapter implements CheerCountCachePort {
  readonly #cache: GenerationGuardedCache;

  constructor(cache: CacheStorePort) {
    this.#cache = new GenerationGuardedCache(cache, CHEER_COUNT_CACHE_TTL_MS);
  }

  wrapReceivedCounts(
    userId: UserId,
    factory: () => Promise<ReceivedCheerCounts>,
  ): Promise<ReceivedCheerCounts> {
    return this.#cache.wrap({
      key: receivedKey(userId),
      schema: RECEIVED_COUNTS_SCHEMA,
      factory,
      ttlMs: CHEER_COUNT_CACHE_TTL_MS,
    });
  }

  wrapSentCount(userId: UserId, factory: () => Promise<number>): Promise<number> {
    return this.#cache.wrap({
      key: sentKey(userId),
      schema: z.number(),
      factory,
      ttlMs: CHEER_COUNT_CACHE_TTL_MS,
    });
  }

  invalidate(userIds: readonly UserId[]): Promise<void> {
    return this.#cache.invalidateMany(
      userIds.flatMap((userId) => [receivedKey(userId), sentKey(userId)]),
    );
  }
}
