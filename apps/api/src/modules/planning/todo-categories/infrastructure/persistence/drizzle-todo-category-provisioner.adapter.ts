import type { SupportedLocale } from "@aido/api/vocabulary";
import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todoCategory } from "#api/platform/database/schema/index";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoCategoryProvisionerPort } from "../../application/ports/todo-category-provisioner.port.js";
import { DEFAULT_CATEGORIES } from "../../domain/todo-categories.constants.js";

@Injectable()
export class DrizzleTodoCategoryProvisionerAdapter implements TodoCategoryProvisionerPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #clock: ClockPort;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>, clock: ClockPort) {
    this.#transactionHost = transactionHost;
    this.#clock = clock;
  }

  async seed(userId: UserId, locale: SupportedLocale): Promise<number> {
    const updatedAt = this.#clock.now();
    const rows = await this.#transactionHost.tx
      .insert(todoCategory)
      .values(
        DEFAULT_CATEGORIES[locale].map((category) => ({
          userId: userId.value,
          ...category,
          updatedAt,
        })),
      )
      .returning({ id: todoCategory.id });
    return rows.length;
  }
}
