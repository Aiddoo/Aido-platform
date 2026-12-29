import { cacheKey } from "#api/platform/cache/keyspace/cache-key";

export const SESSION_CACHE_TTL_MS = 30_000;
export const SESSION_GENERATION_TTL_MS = 2 * SESSION_CACHE_TTL_MS;
export const SessionCacheKey = {
  session: (sessionId: string) => cacheKey("auth", "session", sessionId),
  sessionGeneration: (sessionId: string) => cacheKey("auth", "session-generation", sessionId),
} as const;
