import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { inArray } from "drizzle-orm";

import { userDeliveryPreference } from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type RecipientLocaleOf,
  recipientLocaleOf,
} from "../../../shared/domain/recipient-locale.domain-service.js";
import type { SchedulerPreferenceReaderPort } from "../../application/ports/scheduler-preference.reader.port.js";

@Injectable()
export class DrizzleSchedulerPreferenceReader implements SchedulerPreferenceReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async listActiveTimezones(): Promise<string[]> {
    const preference = userDeliveryPreference();
    const rows = await this.#db.selectDistinct({ timezone: preference.timezone }).from(preference);
    return rows.map((row) => row.timezone);
  }

  async getUserLocales(userIds: readonly UserId[]): Promise<RecipientLocaleOf> {
    if (userIds.length === 0) {
      return recipientLocaleOf(new Map());
    }
    const preference = userDeliveryPreference();
    const preferences = await this.#db
      .select({ userId: preference.userId, locale: preference.locale })
      .from(preference)
      .where(
        inArray(
          preference.userId,
          userIds.map((userId) => userId.value),
        ),
      );
    return recipientLocaleOf(
      new Map(preferences.map((preference) => [preference.userId, preference.locale])),
    );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
