import { GRANTABLE_FEATURE_KEYS, SUBSCRIPTION_STATUS, USER_ROLE } from "@aido/api/vocabulary";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import {
  GenerationGuardedCache,
  type GenerationGuardedCacheKey,
} from "#api/platform/cache/generation-guarded-cache";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { EntitlementCacheInvalidatorPort } from "../../application/ports/entitlement-cache-invalidator.port.js";
import type { EntitlementCachePort } from "../../application/ports/entitlement-cache.port.js";
import type { AccessSnapshotReadModel } from "../../application/read-models/access-snapshot.read-model.js";
import {
  ENTITLEMENT_CACHE_TTL_MS,
  EntitlementCacheKey,
} from "../cache/entitlement-cache.keyspace.js";

// v2 캐시의 resourceBonuses는 기능별 지급 합계다. 1.13.0 이전 값에는 만료 시각이 없다.
const cachedAccessStateSchema = z.object({
  status: z.string().pipe(z.enum(SUBSCRIPTION_STATUS).catch("FREE")).nullable(),
  isAdmin: z.boolean(),
  accessDeadlineMs: z
    .int()
    .pipe(z.coerce.date())
    .transform((date) => date.getTime())
    .nullish(),
  resourceBonuses: z.partialRecord(z.enum(GRANTABLE_FEATURE_KEYS), z.int().nonnegative()),
});

type CachedAccessState = z.infer<typeof cachedAccessStateSchema>;

function toCachedAccessState({ state, grants }: AccessSnapshotReadModel): CachedAccessState {
  return {
    status: state?.subscriptionStatus ?? null,
    isAdmin: state?.role === USER_ROLE.ADMIN,
    accessDeadlineMs: state?.accessDeadline?.epochMilliseconds ?? null,
    resourceBonuses: grants,
  };
}

function fromCachedAccessState(cached: CachedAccessState): AccessSnapshotReadModel {
  const { status, isAdmin, accessDeadlineMs, resourceBonuses: grants } = cached;
  if (status == null && !isAdmin && accessDeadlineMs == null) {
    return { state: null, grants };
  }
  return {
    state: {
      role: isAdmin ? USER_ROLE.ADMIN : USER_ROLE.USER,
      subscriptionStatus: status ?? "FREE",
      accessDeadline:
        accessDeadlineMs == null ? null : Temporal.Instant.fromEpochMilliseconds(accessDeadlineMs),
    },
    grants,
  };
}

function subscriptionKey(userId: UserId): GenerationGuardedCacheKey {
  return {
    valueKey: EntitlementCacheKey.subscription(userId.value),
    generationKey: EntitlementCacheKey.subscriptionGeneration(userId.value),
  };
}

// 다른 Context(billing)가 비우는 문도 같은 key를 쓰므로 한 어댑터가 두 포트를 맡는다
@Injectable()
export class EntitlementCacheAdapter
  implements EntitlementCachePort, EntitlementCacheInvalidatorPort
{
  readonly #cache: GenerationGuardedCache;

  constructor(cacheService: CacheStorePort) {
    this.#cache = new GenerationGuardedCache(cacheService, ENTITLEMENT_CACHE_TTL_MS);
  }

  async wrap(
    userId: UserId,
    factory: () => Promise<AccessSnapshotReadModel>,
  ): Promise<AccessSnapshotReadModel> {
    const cached = await this.#cache.wrap<CachedAccessState>({
      key: subscriptionKey(userId),
      schema: cachedAccessStateSchema,
      factory: async () => toCachedAccessState(await factory()),
      ttlMs: ENTITLEMENT_CACHE_TTL_MS,
    });
    return fromCachedAccessState(cached);
  }

  invalidateEntitlements(userId: UserId): Promise<void> {
    return this.#cache.invalidate(subscriptionKey(userId));
  }
}
