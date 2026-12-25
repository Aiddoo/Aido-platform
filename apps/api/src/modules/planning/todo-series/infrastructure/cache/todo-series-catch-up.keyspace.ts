import { cacheKey } from "#api/platform/cache/keyspace/cache-key";

export const TodoSeriesCatchUpCacheKey = {
  nextCheckAt: (userId: string, utcDate: string) =>
    cacheKey("todo-series", "catch-up", userId, utcDate),
} as const;
