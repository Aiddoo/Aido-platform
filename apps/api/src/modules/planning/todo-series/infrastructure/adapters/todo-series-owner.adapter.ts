import { Inject, Injectable } from "@nestjs/common";

import { AccessStateReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import { UserActivityReaderPort } from "#api/modules/identity/users/identity-users.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoSeriesOwnerPort } from "../../application/ports/todo-series-owner.port.js";
import type { SeriesOwnerActivity } from "../../domain/series-dormancy.domain-service.js";

@Injectable()
export class TodoSeriesOwnerAdapter implements TodoSeriesOwnerPort {
  readonly #activityReader: UserActivityReaderPort;
  readonly #accessStateReader: Pick<AccessStateReaderPort, "listDormancyExemptUserIds">;

  constructor(
    @Inject(UserActivityReaderPort) activityReader: UserActivityReaderPort,
    @Inject(AccessStateReaderPort) accessStateReader: Pick<
      AccessStateReaderPort,
      "listDormancyExemptUserIds"
    >,
  ) {
    this.#activityReader = activityReader;
    this.#accessStateReader = accessStateReader;
  }

  async listOperatingOwners(
    userIds: readonly UserId[],
  ): Promise<ReadonlyMap<string, SeriesOwnerActivity>> {
    const accounts = await this.#activityReader.listActiveAccounts(userIds);
    return new Map(
      accounts.map((account) => [
        account.userId.value,
        {
          lastActiveAt: account.lastActiveAt,
          signedUpAt: account.signedUpAt,
          timezone: account.timezone,
        },
      ]),
    );
  }

  listDormancyExemptUserIds(
    userIds: readonly UserId[],
    at: Temporal.Instant,
  ): Promise<ReadonlySet<string>> {
    return this.#accessStateReader.listDormancyExemptUserIds(userIds, at);
  }
}
