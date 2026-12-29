import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import type { CacheInvalidation, CacheWriteIfCurrent } from "#api/platform/cache/cache-store.port";

type InMemoryCacheOptions = ConstructorParameters<typeof InMemoryCacheStore>[0];

const MISSING_KEY_TTL_MS = -2;

// 운영 포트에 없는 남은 TTL·저장한 키 보기와 비우기를 더한다
export class InspectableCacheStore extends InMemoryCacheStore {
  readonly #expiresAtMsByKey = new Map<string, number>();
  readonly #defaultTtlMs: number;
  readonly #nowMs: () => number;

  constructor(options: InMemoryCacheOptions) {
    super(options);
    this.#defaultTtlMs = options.defaultTtlMs;
    this.#nowMs = options.nowMs ?? (() => Date.now());
  }

  override async set<T>(key: string, value: T, ttlMs: number = this.#defaultTtlMs): Promise<void> {
    await super.set(key, value, ttlMs);
    if (ttlMs > 0) {
      this.#expiresAtMsByKey.set(key, this.#nowMs() + ttlMs);
    }
  }

  override async getOrCreateGeneration(
    key: string,
    candidate: string,
    ttlMs: number,
  ): Promise<string | undefined> {
    const generation = await super.getOrCreateGeneration(key, candidate, ttlMs);
    if (generation === candidate) {
      this.#expiresAtMsByKey.set(key, this.#nowMs() + ttlMs);
    }
    return generation;
  }

  override async setIfCurrent<T>(write: CacheWriteIfCurrent<T>): Promise<boolean> {
    const stored = await super.setIfCurrent(write);
    if (stored) {
      this.#expiresAtMsByKey.set(write.valueKey, this.#nowMs() + write.ttlMs);
    }
    return stored;
  }

  override async invalidate(request: CacheInvalidation): Promise<void> {
    await super.invalidate(request);
    for (const key of request.valueKeysByGenerationKey.keys()) {
      this.#expiresAtMsByKey.set(key, this.#nowMs() + request.ttlMs);
    }
  }

  /** 남은 밀리초. 키가 없으면 -2 */
  async ttl(key: string): Promise<number> {
    const expiresAtMs = this.#expiresAtMsByKey.get(key);
    if (expiresAtMs == null || !(await this.has(key))) {
      return MISSING_KEY_TTL_MS;
    }
    return expiresAtMs - this.#nowMs();
  }

  async listKeys(): Promise<string[]> {
    const keys = [...this.#expiresAtMsByKey.keys()];
    const existence = await Promise.all(keys.map((key) => this.has(key)));
    return keys.filter((_key, index) => existence[index] === true);
  }

  async reset(): Promise<void> {
    await Promise.all([...this.#expiresAtMsByKey.keys()].map((key) => this.del(key)));
    this.#expiresAtMsByKey.clear();
  }
}
