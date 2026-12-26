import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { ClockPort } from "#api/shared/application/ports/clock.port";

import {
  type TodoSeriesCatchUpCheck,
  TodoSeriesCatchUpThrottlePort,
} from "../../application/ports/todo-series-catch-up-throttle.port.js";
import { TodoSeriesCatchUpCacheKey } from "../cache/todo-series-catch-up.keyspace.js";

const NEXT_CHECK_AT_MS_SCHEMA = z.int().nonnegative();

function toKey({ userId, date }: TodoSeriesCatchUpCheck): string {
  return TodoSeriesCatchUpCacheKey.nextCheckAt(userId.value, date.toString());
}

@Injectable()
export class TodoSeriesCatchUpThrottleAdapter extends TodoSeriesCatchUpThrottlePort {
  readonly #cache: Pick<CacheStorePort, "get" | "set">;
  readonly #clock: ClockPort;

  constructor(cache: CacheStorePort, clock: ClockPort) {
    super();
    this.#cache = cache;
    this.#clock = clock;
  }

  async findNextCheckAt(check: TodoSeriesCatchUpCheck): Promise<Temporal.Instant | null> {
    const nextCheckAtMs = await this.#cache.get(toKey(check), NEXT_CHECK_AT_MS_SCHEMA);
    return nextCheckAtMs == null ? null : Temporal.Instant.fromEpochMilliseconds(nextCheckAtMs);
  }

  storeNextCheckAt(check: TodoSeriesCatchUpCheck, nextCheckAt: Temporal.Instant): Promise<void> {
    const nextCheckAtMs = nextCheckAt.epochMilliseconds;
    // 그 시각이 지나면 기록이 없는 것과 같으므로 그때 지운다
    const ttlMs = nextCheckAtMs - this.#clock.now().epochMilliseconds;
    return this.#cache.set(toKey(check), nextCheckAtMs, ttlMs);
  }
}
