import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, inArray, max } from "drizzle-orm";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { nudge as nudgeTable } from "#api/platform/database/schema/index";

import type {
  ListNudgeAvailabilityParams,
  NudgeAvailabilityReaderPort,
} from "../../application/ports/nudge-availability.reader.port.js";
import type { NudgeAvailabilityReadModel } from "../../application/read-models/nudge-availability.read-model.js";
import { resolveNudgeAvailability } from "../../domain/nudge-availability.domain-service.js";

@Injectable()
export class DrizzleNudgeAvailabilityReader implements NudgeAvailabilityReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async listForTodos(params: ListNudgeAvailabilityParams): Promise<NudgeAvailabilityReadModel[]> {
    const { senderId, todos, today, now } = params;
    if (todos.length === 0) {
      return [];
    }
    const rows = await this.#transactionHost.tx
      .select({ todoId: nudgeTable.todoId, lastSentAt: max(nudgeTable.createdAt) })
      .from(nudgeTable)
      .where(
        and(
          eq(nudgeTable.senderId, senderId.value),
          inArray(
            nudgeTable.todoId,
            todos.map((todo) => todo.todoId.value),
          ),
        ),
      )
      .groupBy(nudgeTable.todoId);
    const lastSentAtByTodo = new Map(rows.map((row) => [row.todoId, row.lastSentAt]));
    return todos.map((todo) =>
      resolveNudgeAvailability({
        todo,
        today,
        lastSentAt: lastSentAtByTodo.get(todo.todoId.value) ?? null,
        now,
      }),
    );
  }
}
