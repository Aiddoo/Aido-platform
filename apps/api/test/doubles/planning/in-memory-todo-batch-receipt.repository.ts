import { TodoBatchReceiptRepositoryPort } from "#api/modules/planning/todos/application/ports/todo-batch-receipt.repository.port";
import { TodoBatchReceipt } from "#api/modules/planning/todos/domain/todo-batch-receipt.vo";
import type { TodoBatchRequest } from "#api/modules/planning/todos/domain/todo-batch-request.vo";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class InMemoryTodoBatchReceiptRepository extends TodoBatchReceiptRepositoryPort {
  readonly #receipts = new Map<string, TodoBatchReceipt>();

  async findByRequest(userId: UserId, request: TodoBatchRequest): Promise<TodoBatchReceipt | null> {
    return this.#receipts.get(`${userId.value}:${request.requestId}`) ?? null;
  }

  async insert(receipt: TodoBatchReceipt): Promise<void> {
    const { userId, requestId } = receipt.toPrimitives();
    const key = `${userId}:${requestId}`;
    if (this.#receipts.has(key)) {
      throw new Error("같은 묶음 접수가 이미 있다");
    }
    this.#receipts.set(key, receipt);
  }

  async deleteCreatedBefore(userId: UserId, cutoff: Temporal.Instant): Promise<void> {
    for (const [key, receipt] of this.#receipts) {
      const { userId: ownerId, createdAt } = receipt.toPrimitives();
      if (ownerId === userId.value && Temporal.Instant.compare(createdAt, cutoff) < 0) {
        this.#receipts.delete(key);
      }
    }
  }
}
