import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, inArray } from "drizzle-orm";

import { freeAccessCondition } from "#api/modules/access/feature-grants/access-feature-grants-persistence.public";
import { userRecipients } from "#api/modules/identity/users/identity-users-persistence.public";
import { todoDaysInPeriodByUser } from "#api/modules/planning/todos/planning-todos-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantToDate } from "#api/shared/domain/time/instant";

import type {
  WeeklyAchievementStatsReaderPort,
  WeeklyStatsParams,
} from "../../application/ports/weekly-achievement-stats.reader.port.js";
import type {
  WeeklyTodoDaysReadModel,
  WeeklyAchievementRecipientReadModel,
} from "../../application/read-models/scheduler.read-model.js";
import { afterRecipient, userInTimezones } from "./scheduler.query-fragment.js";

@Injectable()
export class DrizzleWeeklyAchievementStatsReader implements WeeklyAchievementStatsReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #clock: ClockPort;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>, clock: ClockPort) {
    this.#transactionHost = transactionHost;
    this.#clock = clock;
  }

  groupTodoDaysByUser(
    params: WeeklyStatsParams,
    page: RecipientPage,
  ): Promise<WeeklyTodoDaysReadModel[]> {
    const { timezones, periodStart, periodEnd } = params;
    const days = todoDaysInPeriodByUser({
      periodStart,
      periodEnd,
      ownerCondition: (userId) =>
        and(afterRecipient(userId, page), userInTimezones(userId, timezones)),
    });
    return this.#db.select().from(days).orderBy(asc(days.userId)).limit(page.limit);
  }

  async listFreeRecipients(
    userIds: readonly UserId[],
  ): Promise<WeeklyAchievementRecipientReadModel[]> {
    if (userIds.length === 0) {
      return [];
    }
    const recipients = userRecipients();
    return this.#db
      .select({
        userId: recipients.userId,
        lastSeenAppVersion: recipients.lastSeenAppVersion,
      })
      .from(recipients.table)
      .where(
        and(
          inArray(
            recipients.userId,
            userIds.map((userId) => userId.value),
          ),
          freeAccessCondition(recipients.table, instantToDate(this.#clock.now())),
        ),
      );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
