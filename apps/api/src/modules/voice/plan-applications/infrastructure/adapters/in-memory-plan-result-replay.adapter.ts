import type { z } from "zod";

import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import type { CacheStorePort } from "#api/platform/cache/cache-store.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  PlanResultReplayFactoryPort,
  type PlanResultReplayOptions,
} from "../../application/ports/plan-result-replay-factory.port.js";
import type { PlanResultReplay } from "../../application/ports/plan-result-replay.port.js";
import { PlanResultReplayKey } from "../cache/plan-result-replay.keyspace.js";

/** 말한 내용에서 나온 결과라 Redis에 두지 않고 프로세스 메모리에만 잠시 둔다(서버 인스턴스는 하나다). */
class InMemoryPlanResultReplayAdapter<T> implements PlanResultReplay<T> {
  readonly #cache: Pick<CacheStorePort, "get" | "set">;
  readonly #namespace: string;
  readonly #schema: z.ZodType<T>;

  constructor({ namespace, schema, ttlMs, maxItems }: PlanResultReplayOptions<T>) {
    this.#cache = new InMemoryCacheStore({ defaultTtlMs: ttlMs, maxItems });
    this.#namespace = namespace;
    this.#schema = schema;
  }

  async save(userId: UserId, idempotencyKey: string, result: T): Promise<void> {
    await this.#cache.set(this.#key(userId, idempotencyKey), result);
  }

  async find(userId: UserId, idempotencyKey: string): Promise<T | null> {
    return (await this.#cache.get(this.#key(userId, idempotencyKey), this.#schema)) ?? null;
  }

  #key(userId: UserId, idempotencyKey: string): string {
    return PlanResultReplayKey.result(this.#namespace, userId.value, idempotencyKey);
  }
}

export class InMemoryPlanResultReplayFactoryAdapter extends PlanResultReplayFactoryPort {
  forNamespace<TResult>(options: PlanResultReplayOptions<TResult>): PlanResultReplay<TResult> {
    return new InMemoryPlanResultReplayAdapter(options);
  }
}
