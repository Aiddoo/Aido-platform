import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { pgView, text } from "drizzle-orm/pg-core";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";

import { RetentionTimezoneReaderPort } from "../../application/ports/retention-timezone.reader.port.js";

const postgresTimezones = pgView("pg_timezone_names", { name: text().notNull() }).existing();

@Injectable()
export class DrizzleRetentionTimezoneReader extends RetentionTimezoneReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    super();
    this.#transactionHost = transactionHost;
  }

  async listAvailableTimezones(): Promise<string[]> {
    const rows = await this.#transactionHost.tx.select().from(postgresTimezones);
    return rows.map(({ name }) => name);
  }
}
