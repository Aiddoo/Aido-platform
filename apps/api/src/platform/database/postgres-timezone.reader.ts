import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { pgView, text } from "drizzle-orm/pg-core";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import {
  DATABASE_CACHE_TTL_MS,
  DatabaseCacheKey,
} from "#api/platform/cache/keyspace/database.keyspace";
import { parseTimezoneName } from "#api/shared/domain/time/timezone-name";

import type { DrizzleTransactionalAdapter } from "./database.client.js";

const timezoneNames = pgView("pg_timezone_names", { name: text().notNull() }).existing();
const timezoneNamesSchema = z.array(z.string());

// CET 같은 짧은 이름은 DB가 고정 약어로 읽을 수 있어 ICU가 확인한 지역 이름만 보낸다.
export function resolvePostgresTimezone(
  stored: string,
  available: ReadonlySet<string>,
): string | null {
  const timezone = parseTimezoneName(stored);
  if (timezone == null || timezone === "UTC") {
    return timezone;
  }
  if (timezone.includes("/")) {
    return available.has(timezone) ? timezone : null;
  }
  const region = new Intl.DateTimeFormat("en", { timeZone: timezone }).resolvedOptions().timeZone;
  if (region === "UTC") {
    return region;
  }
  return region.includes("/") && available.has(region) ? region : null;
}

@Injectable()
export class PostgresTimezoneReader {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #cache: Pick<CacheStorePort, "wrap">;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    cache: CacheStorePort,
  ) {
    this.#transactionHost = transactionHost;
    this.#cache = cache;
  }

  async listAvailableTimezones(): Promise<ReadonlySet<string>> {
    const names = await this.#cache.wrap({
      key: DatabaseCacheKey.timezoneNames(),
      schema: timezoneNamesSchema,
      factory: async () => {
        const rows = await this.#transactionHost.tx.select().from(timezoneNames);
        return rows.map(({ name }) => name);
      },
      ttlMs: DATABASE_CACHE_TTL_MS.TIMEZONE_NAMES,
    });
    return new Set(names);
  }
}
