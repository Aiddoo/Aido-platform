import { USER_STATUS } from "@aido/api/vocabulary";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import {
  GenerationGuardedCache,
  type GenerationGuardedCacheKey,
} from "#api/platform/cache/generation-guarded-cache";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  CachedSession,
  SessionCachePort,
} from "../../application/ports/session-cache.port.js";
import type { SessionId } from "../../domain/session-id.vo.js";
import {
  SESSION_CACHE_TTL_MS,
  SESSION_GENERATION_TTL_MS,
  SessionCacheKey,
} from "../cache/session-cache.keyspace.js";

/** in-memory는 Date, Redis는 ISO 문자열을 돌려주므로 둘 다 받는다(포트 타입과 같다). */
const CACHED_TIMESTAMP_SCHEMA = z.union([z.date(), z.iso.datetime({ offset: true })]);

const CACHED_SESSION_SCHEMA = z.object({
  userId: z.string().min(1),
  expiresAt: CACHED_TIMESTAMP_SCHEMA,
  revokedAt: CACHED_TIMESTAMP_SCHEMA.nullable(),
  userStatus: z.enum(USER_STATUS),
  userDeletedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

type CachedSessionValue = z.infer<typeof CACHED_SESSION_SCHEMA>;

function sessionKey(sessionId: SessionId): GenerationGuardedCacheKey {
  return {
    valueKey: SessionCacheKey.session(sessionId.value),
    generationKey: SessionCacheKey.sessionGeneration(sessionId.value),
  };
}

@Injectable()
export class SessionCacheAdapter implements SessionCachePort {
  readonly #sessions: GenerationGuardedCache;
  readonly #cacheService: CacheStorePort;

  constructor(cacheService: CacheStorePort) {
    this.#sessions = new GenerationGuardedCache(cacheService, SESSION_GENERATION_TTL_MS);
    this.#cacheService = cacheService;
  }

  async wrapSession(
    sessionId: SessionId,
    factory: () => Promise<CachedSession>,
  ): Promise<CachedSession> {
    const value = await this.#sessions.wrap<CachedSessionValue>({
      key: sessionKey(sessionId),
      schema: CACHED_SESSION_SCHEMA,
      factory: async () => {
        const session = await factory();
        return { ...session, userId: session.userId.value };
      },
      ttlMs: SESSION_CACHE_TTL_MS,
    });
    return { ...value, userId: UserId.reconstitute(value.userId) };
  }

  invalidateSessions(sessionIds: readonly SessionId[]): Promise<void> {
    return this.#sessions.invalidateMany(sessionIds.map(sessionKey));
  }

  evictSession(sessionId: SessionId): Promise<void> {
    return this.#cacheService.del(SessionCacheKey.session(sessionId.value));
  }
}
