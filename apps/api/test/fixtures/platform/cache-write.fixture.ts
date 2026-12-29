import type { CacheWriteIfCurrent } from "#api/platform/cache/cache-store.port";

export function createCacheWriteFixture(
  overrides: Partial<CacheWriteIfCurrent<string>> = {},
): CacheWriteIfCurrent<string> {
  return {
    valueKey: "contract:value",
    generationKey: "contract:generation",
    expectedGeneration: "first",
    value: "stale",
    ttlMs: 60_000,
    ...overrides,
  };
}
