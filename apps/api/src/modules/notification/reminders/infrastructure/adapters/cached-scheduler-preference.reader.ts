import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { SchedulerPreferenceReaderPort } from "../../application/ports/scheduler-preference.reader.port.js";
import { ReminderCacheKey, REMINDER_CACHE_TTL_MS } from "../cache/reminder-cache.keyspace.js";
import { DrizzleSchedulerPreferenceReader } from "../persistence/drizzle-scheduler-preference.reader.js";

const activeTimezonesSchema = z.array(z.string());

@Injectable()
export class CachedSchedulerPreferenceReader extends SchedulerPreferenceReaderPort {
  readonly #reader: SchedulerPreferenceReaderPort;
  readonly #cache: Pick<CacheStorePort, "wrap">;

  constructor(reader: DrizzleSchedulerPreferenceReader, cache: CacheStorePort) {
    super();
    this.#reader = reader;
    this.#cache = cache;
  }

  listActiveTimezones() {
    return this.#cache.wrap({
      key: ReminderCacheKey.activeTimezones(),
      schema: activeTimezonesSchema,
      factory: () => this.#reader.listActiveTimezones(),
      ttlMs: REMINDER_CACHE_TTL_MS,
    });
  }

  getUserLocales(userIds: readonly UserId[]) {
    return this.#reader.getUserLocales(userIds);
  }
}
