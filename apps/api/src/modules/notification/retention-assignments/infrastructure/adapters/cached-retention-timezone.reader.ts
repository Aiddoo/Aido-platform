import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";

import { RetentionTimezoneReaderPort } from "../../application/ports/retention-timezone.reader.port.js";
import { RETENTION_CACHE_TTL_MS, RetentionCacheKey } from "../cache/retention-cache.keyspace.js";
import { DrizzleRetentionTimezoneReader } from "../persistence/drizzle-retention-timezone.reader.js";

const timezoneNamesSchema = z.array(z.string());

@Injectable()
export class CachedRetentionTimezoneReader extends RetentionTimezoneReaderPort {
  readonly #reader: RetentionTimezoneReaderPort;
  readonly #cache: Pick<CacheStorePort, "wrap">;

  constructor(reader: DrizzleRetentionTimezoneReader, cache: CacheStorePort) {
    super();
    this.#reader = reader;
    this.#cache = cache;
  }

  listAvailableTimezones() {
    return this.#cache.wrap({
      key: RetentionCacheKey.postgresTimezoneNames(),
      schema: timezoneNamesSchema,
      factory: () => this.#reader.listAvailableTimezones(),
      ttlMs: RETENTION_CACHE_TTL_MS.POSTGRES_TIMEZONE_NAMES,
    });
  }
}
