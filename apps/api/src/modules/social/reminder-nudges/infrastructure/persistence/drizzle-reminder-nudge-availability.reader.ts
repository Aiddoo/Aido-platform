import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, inArray, max } from "drizzle-orm";

import { todoCountsOnDayByUser } from "#api/modules/planning/todos/planning-todos-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { reminderNudge as reminderNudgeTable } from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type {
  ListReminderNudgeAvailabilityParams,
  ReminderNudgeAvailabilityReaderPort,
} from "../../application/ports/reminder-nudge-availability.reader.port.js";
import type { ReminderNudgeAvailabilityReadModel } from "../../application/read-models/reminder-nudge-availability.read-model.js";
import { resolveReminderNudgeAvailability } from "../../domain/reminder-nudge-availability.domain-service.js";

@Injectable()
export class DrizzleReminderNudgeAvailabilityReader implements ReminderNudgeAvailabilityReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async listForReceivers(
    params: ListReminderNudgeAvailabilityParams,
  ): Promise<ReminderNudgeAvailabilityReadModel[]> {
    const { senderId, receivers, today, now } = params;
    if (receivers.length === 0) {
      return [];
    }
    const receiverIds = receivers.map((receiver) => receiver.userId);
    const [todayTodoCounts, lastSentAts] = await Promise.all([
      this.#todayTodoCounts(receiverIds, today),
      this.#lastSentAts(senderId, receiverIds),
    ]);
    return receivers.map(({ userId, isFriend }) =>
      resolveReminderNudgeAvailability({
        isFriend,
        todayTodoCount: todayTodoCounts.get(userId.value) ?? 0,
        lastSentAt: lastSentAts.get(userId.value) ?? null,
        now,
      }),
    );
  }

  async #todayTodoCounts(
    receiverIds: readonly UserId[],
    today: Temporal.PlainDate,
  ): Promise<Map<string, number>> {
    const counts = todoCountsOnDayByUser(receiverIds, today);
    const rows = await this.#db.select({ userId: counts.userId, count: counts.count }).from(counts);
    return new Map(rows.map((row) => [row.userId, row.count]));
  }

  async #lastSentAts(
    senderId: UserId,
    receiverIds: readonly UserId[],
  ): Promise<Map<string, Temporal.Instant | null>> {
    const rows = await this.#db
      .select({
        receiverId: reminderNudgeTable.receiverId,
        lastSentAt: max(reminderNudgeTable.createdAt),
      })
      .from(reminderNudgeTable)
      .where(
        and(
          eq(reminderNudgeTable.senderId, senderId.value),
          inArray(
            reminderNudgeTable.receiverId,
            receiverIds.map((receiverId) => receiverId.value),
          ),
        ),
      )
      .groupBy(reminderNudgeTable.receiverId);
    return new Map(rows.map((row) => [row.receiverId, row.lastSentAt]));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
