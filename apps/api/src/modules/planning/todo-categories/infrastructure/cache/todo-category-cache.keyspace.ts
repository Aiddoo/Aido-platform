import { cacheKey } from "#api/platform/cache/keyspace/cache-key";

export const TODO_CATEGORY_CACHE_TTL_MS = 5 * 60_000;
// list-v2: 그림(icon) 칸이 없는 이전 서버 값을 TTL 동안 읽지 않게 버전을 올렸다
export const TodoCategoryCacheKey = {
  list: (userId: string) => cacheKey("todo-category", "list-v2", userId),
  listGeneration: (userId: string) => cacheKey("todo-category", "list-generation", userId),
} as const;
