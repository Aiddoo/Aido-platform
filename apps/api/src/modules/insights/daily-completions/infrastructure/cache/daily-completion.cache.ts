import { randomUUID } from "node:crypto";

import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  DailyCompletionCachePort,
  DailyCompletionCacheRead,
} from "../../application/ports/daily-completion-cache.port.js";
import {
  type DailyCompletionRangeReadModel,
  toDailyCompletionSnapshot,
} from "../../application/read-models/daily-completion-range.read-model.js";
import type { DateRange } from "../../domain/date-range.vo.js";
import {
  DAILY_COMPLETION_RANGE_ROW_SCHEMA,
  toDailyCompletionRange,
} from "./daily-completion-cache.mapper.js";
import {
  DAILY_COMPLETION_CACHE_MAX_RANGE_DAYS,
  DAILY_COMPLETION_CACHE_TTL_MS,
  DAILY_COMPLETION_GENERATION_TTL_MS,
  DailyCompletionCacheKey,
} from "./daily-completion.keyspace.js";

function keyDates(range: DateRange) {
  return { start: range.start.toString(), end: range.end.toString() };
}

@Injectable()
export class DailyCompletionCache implements DailyCompletionCachePort {
  readonly #cache: CacheStorePort;

  constructor(cache: CacheStorePort) {
    this.#cache = cache;
  }

  readRange(userId: UserId, range: DateRange): Promise<DailyCompletionCacheRead> {
    return this.#read(userId, range, DailyCompletionCacheKey.range);
  }

  storeRangeIfCurrent(
    userId: UserId,
    generation: string,
    value: DailyCompletionRangeReadModel,
  ): Promise<void> {
    return this.#storeIfCurrent(userId, {
      generation,
      value,
      keyOf: DailyCompletionCacheKey.range,
    });
  }

  readPublicRange(ownerUserId: UserId, range: DateRange): Promise<DailyCompletionCacheRead> {
    return this.#read(ownerUserId, range, DailyCompletionCacheKey.publicRange);
  }

  storePublicRangeIfCurrent(
    ownerUserId: UserId,
    generation: string,
    value: DailyCompletionRangeReadModel,
  ): Promise<void> {
    return this.#storeIfCurrent(ownerUserId, {
      generation,
      value,
      keyOf: DailyCompletionCacheKey.publicRange,
    });
  }

  async invalidate(userId: UserId): Promise<void> {
    // 세대를 회전하면 이전 범위 값은 닿지 않고 값 TTL(10분)에 사라진다. 키 전체 SCAN을 기다리지 않는다
    await this.#cache.set(
      DailyCompletionCacheKey.generation(userId.value),
      randomUUID(),
      DAILY_COMPLETION_GENERATION_TTL_MS,
    );
  }

  async #read(
    userId: UserId,
    range: DateRange,
    keyOf: typeof DailyCompletionCacheKey.range,
  ): Promise<DailyCompletionCacheRead> {
    const generation = await this.#getGeneration(userId);
    if (range.dayCount > DAILY_COMPLETION_CACHE_MAX_RANGE_DAYS) {
      return { generation, value: null };
    }
    const cached = await this.#cache.get(
      keyOf(userId.value, generation, keyDates(range)),
      DAILY_COMPLETION_RANGE_ROW_SCHEMA,
    );
    const verifiedGeneration = await this.#getGeneration(userId);

    if (verifiedGeneration !== generation) {
      return { generation: verifiedGeneration, value: null };
    }
    return { generation, value: cached == null ? null : toDailyCompletionRange(cached, range) };
  }

  async #storeIfCurrent(
    userId: UserId,
    {
      generation,
      value,
      keyOf,
    }: {
      readonly generation: string;
      readonly value: DailyCompletionRangeReadModel;
      readonly keyOf: typeof DailyCompletionCacheKey.range;
    },
  ): Promise<void> {
    if (value.range.dayCount > DAILY_COMPLETION_CACHE_MAX_RANGE_DAYS) {
      return;
    }
    if ((await this.#getGeneration(userId)) !== generation) {
      return;
    }
    // 검사 직후 무효화되어도 캡처한 세대 namespace에만 저장한다.
    const key = keyOf(userId.value, generation, keyDates(value.range));
    await this.#cache.set(key, toDailyCompletionSnapshot(value), DAILY_COMPLETION_CACHE_TTL_MS);
  }

  async #getGeneration(userId: UserId): Promise<string> {
    const key = DailyCompletionCacheKey.generation(userId.value);
    const cachedGeneration = await this.#cache.get(key, z.string());
    if (cachedGeneration != null) {
      return cachedGeneration;
    }

    const generation = randomUUID();
    await this.#cache.set(key, generation, DAILY_COMPLETION_GENERATION_TTL_MS);
    return generation;
  }
}
