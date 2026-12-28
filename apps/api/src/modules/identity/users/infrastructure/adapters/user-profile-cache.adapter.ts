import { currentUserSchema } from "@aido/api/contracts/auth/v1";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import {
  GenerationGuardedCache,
  type GenerationGuardedCacheKey,
} from "#api/platform/cache/generation-guarded-cache";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  CachedUserProfile,
  UserProfileCachePort,
} from "../../application/ports/user-profile-cache.port.js";
import type { UserProfileInvalidatorPort } from "../../application/ports/user-profile-invalidator.port.js";
import {
  USER_PROFILE_CACHE_TTL_MS,
  UserProfileCacheKey,
  userProfileTtlMs,
} from "../cache/user-profile-cache.keyspace.js";

const cachedUserProfileSchema = currentUserSchema
  .omit({ userId: true, sessionId: true, isPremium: true, entitlements: true })
  .required()
  .extend({ id: z.string() });

function userProfileKey(userId: UserId): GenerationGuardedCacheKey {
  return {
    valueKey: UserProfileCacheKey.userProfile(userId.value),
    generationKey: UserProfileCacheKey.userProfileGeneration(userId.value),
  };
}

@Injectable()
export class UserProfileCacheAdapter implements UserProfileCachePort, UserProfileInvalidatorPort {
  readonly #userProfiles: GenerationGuardedCache;
  readonly #clock: ClockPort;

  constructor(cacheService: CacheStorePort, clock: ClockPort) {
    this.#userProfiles = new GenerationGuardedCache(cacheService, USER_PROFILE_CACHE_TTL_MS);
    this.#clock = clock;
  }

  invalidateUserProfile(userId: UserId): Promise<void> {
    return this.#userProfiles.invalidate(userProfileKey(userId));
  }

  async wrapUserProfile(
    userId: UserId,
    factory: () => Promise<CachedUserProfile | null>,
  ): Promise<CachedUserProfile | null> {
    const profile = await this.#userProfiles.wrap({
      key: userProfileKey(userId),
      schema: cachedUserProfileSchema.refine((cached) => cached.id === userId.value).optional(),
      factory: async () => {
        const loaded = await factory();
        return loaded == null ? undefined : { ...loaded, id: loaded.id.value };
      },
      ttlMs: (cached) => userProfileTtlMs(cached ?? null, this.#clock.now()),
    });
    return profile == null ? null : { ...profile, id: UserId.reconstitute(profile.id) };
  }
}
