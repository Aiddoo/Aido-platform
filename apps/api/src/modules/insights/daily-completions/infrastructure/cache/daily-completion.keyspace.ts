import { cacheKey } from "#api/platform/cache/keyspace/cache-key";
import { DAY_MS } from "#api/shared/domain/time/time-units";

export const DAILY_COMPLETION_CACHE_TTL_MS = 10 * 60_000;
export const DAILY_COMPLETION_GENERATION_TTL_MS = DAY_MS;
/** 이보다 긴 구간은 담지 않는다. memory 저장소는 항목 수로만 막아 1년치 값이 쌓이면 힙이 모자랄 수 있다 */
export const DAILY_COMPLETION_CACHE_MAX_RANGE_DAYS = 62;

interface DailyCompletionKeyDates {
  readonly start: string;
  readonly end: string;
}

// range-v4: categoryBreakdown이 없는 이전 서버 값과 섞이지 않게 버전을 올렸다. 배포 중 두 서버가 함께 무효화하도록 세대 키는 그대로 둔다
export const DailyCompletionCacheKey = {
  generation: (userId: string) => cacheKey("daily-completion", "range-v1", userId, "generation"),
  range: (userId: string, generation: string, dates: DailyCompletionKeyDates) =>
    cacheKey("daily-completion", "range-v4", userId, generation, "own", dates.start, dates.end),
  publicRange: (userId: string, generation: string, dates: DailyCompletionKeyDates) =>
    cacheKey("daily-completion", "range-v4", userId, generation, "public", dates.start, dates.end),
} as const;
