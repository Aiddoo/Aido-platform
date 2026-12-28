import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { GenerationGuardedCache } from "#api/platform/cache/generation-guarded-cache";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { FriendshipCachePort } from "../../application/ports/friendship-cache.port.js";
import { FriendshipCacheKey, FRIENDSHIP_CACHE_TTL_MS } from "../cache/friendship-cache.keyspace.js";

function countKey(userId: UserId) {
  return {
    valueKey: FriendshipCacheKey.count(userId.value),
    generationKey: FriendshipCacheKey.countGeneration(userId.value),
  };
}

@Injectable()
export class FriendshipCacheAdapter implements FriendshipCachePort {
  readonly #friendCounts: GenerationGuardedCache;

  constructor(cacheStore: CacheStorePort) {
    this.#friendCounts = new GenerationGuardedCache(cacheStore, FRIENDSHIP_CACHE_TTL_MS.COUNT);
  }

  wrapFriendCount(userId: UserId, factory: () => Promise<number>): Promise<number> {
    return this.#friendCounts.wrap({
      key: countKey(userId),
      schema: z.number(),
      factory,
      ttlMs: FRIENDSHIP_CACHE_TTL_MS.COUNT,
    });
  }

  invalidateFriendCounts(userIds: readonly UserId[]): Promise<void> {
    return this.#friendCounts.invalidateMany(userIds.map(countKey));
  }
}
