import { cacheKey } from "./cache-key.js";

// DB의 tzdata를 갱신하면 다음 날까지 새 시간대 목록을 반영한다.
export const DATABASE_CACHE_TTL_MS = {
  TIMEZONE_NAMES: 24 * 60 * 60_000,
} as const;

export const DatabaseCacheKey = {
  timezoneNames: () => cacheKey("database", "timezone-names"),
} as const;
