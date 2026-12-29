import { z } from "zod";

/** 이전 배포의 JSON도 읽으므로 소비처 스키마로 날짜를 복원하고 형식이 다르면 캐시 미스로 처리한다. */
export type CacheValueSchema<T> = z.ZodType<T>;

export type CacheWrapTtlMs<T> = number | ((value: T) => number);

/** factory가 돌려준 값은 schema로 다시 읽을 수 있어야 한다. */
export interface CacheWrapRequest<T> {
  readonly key: string;
  readonly schema: CacheValueSchema<T>;
  readonly factory: () => Promise<T>;
  readonly ttlMs?: CacheWrapTtlMs<T>;
}

export const cacheGenerationSchema = z.string().min(1);

export interface CacheWriteIfCurrent<T> {
  readonly valueKey: string;
  readonly generationKey: string;
  readonly expectedGeneration: string;
  readonly value: T;
  readonly ttlMs: number;
}

export interface CacheInvalidation {
  readonly valueKeysByGenerationKey: ReadonlyMap<string, ReadonlySet<string>>;
  readonly generation: string;
  readonly ttlMs: number;
}

export interface CacheStats {
  readonly hits: number;
  readonly misses: number;
  /** 저장소가 셀 수 없으면(Redis) -1 */
  readonly keys: number;
}

export function resolveWrapTtlMs<T>(ttlMs: CacheWrapTtlMs<T>, value: T): number;
export function resolveWrapTtlMs<T>(
  ttlMs: CacheWrapTtlMs<T> | undefined,
  value: T,
): number | undefined;
export function resolveWrapTtlMs<T>(
  ttlMs: CacheWrapTtlMs<T> | undefined,
  value: T,
): number | undefined {
  return typeof ttlMs === "function" ? ttlMs(value) : ttlMs;
}

/**
 * 범용 캐시 저장소. TTL은 밀리초 숫자이고 생략하면 `CACHE_DEFAULT_TTL_MS`, 0이면 저장하지 않는다.
 *
 * 장애 계약(fail-open): 읽기(get·mget·has)는 백엔드 장애 때 미스와 같고
 * (undefined·false), 쓰기(set·del)는 던지지 않는다. TTL이 낡은 값의 상한이다.
 * 모든 구현은 `test/contracts/platform/cache-store.contract.ts`를 통과해야 한다.
 */
export abstract class CacheStorePort {
  abstract get<T>(key: string, schema: CacheValueSchema<T>): Promise<T | undefined>;
  abstract set<T>(key: string, value: T, ttlMs?: number): Promise<void>;
  abstract del(key: string): Promise<void>;
  /** 키가 없을 때만 새 토큰을 설치한다. 세대를 확인할 수 없으면 저장을 건너뛴다. */
  abstract getOrCreateGeneration(
    key: string,
    candidate: string,
    ttlMs: number,
  ): Promise<string | undefined>;
  /** 세대 비교와 저장은 원자적이다. 세대가 사라졌으면 어떤 값도 쓰지 않는다. */
  abstract setIfCurrent<T>(write: CacheWriteIfCurrent<T>): Promise<boolean>;
  /** 같은 세대를 쓰는 값은 세대 교체와 함께 지운다. */
  abstract invalidate(request: CacheInvalidation): Promise<void>;
  abstract mget<T>(
    keys: readonly string[],
    schema: CacheValueSchema<T>,
  ): Promise<(T | undefined)[]>;
  /** 미스면 factory 결과를 저장해 돌려준다. 같은 key의 동시 미스는 factory를 한 번만 부른다. */
  abstract wrap<T>(request: CacheWrapRequest<T>): Promise<T>;
  abstract has(key: string): Promise<boolean>;
  abstract getStats(): CacheStats;
}
