import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, lt } from "drizzle-orm";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todoBatchReceipt } from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoBatchReceiptRepositoryPort } from "../../application/ports/todo-batch-receipt.repository.port.js";
import { TodoBatchReceipt } from "../../domain/todo-batch-receipt.vo.js";
import type { TodoBatchRequest } from "../../domain/todo-batch-request.vo.js";

@Injectable()
export class DrizzleTodoBatchReceiptRepository implements TodoBatchReceiptRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findByRequest(userId: UserId, request: TodoBatchRequest): Promise<TodoBatchReceipt | null> {
    const row = await this.#db.query.todoBatchReceipt.findFirst({
      where: { userId: userId.value, requestId: request.requestId },
    });
    return row == null ? null : TodoBatchReceipt.reconstitute(row);
  }

  async insert(receipt: TodoBatchReceipt): Promise<void> {
    const { todoIds, ...columns } = receipt.toPrimitives();
    await this.#db.insert(todoBatchReceipt).values({ ...columns, todoIds: [...todoIds] });
  }

  async deleteCreatedBefore(userId: UserId, cutoff: Temporal.Instant): Promise<void> {
    await this.#db
      .delete(todoBatchReceipt)
      .where(
        and(eq(todoBatchReceipt.userId, userId.value), lt(todoBatchReceipt.createdAt, cutoff)),
      );
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
