import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoBatchReceipt } from "../../domain/todo-batch-receipt.vo.js";
import type { TodoBatchRequest } from "../../domain/todo-batch-request.vo.js";

// 생성 잠금(TodoCategoryLockKeys.userCategories·TodoLockKeys.sortOrder)을 쥔 UoW 안에서 부른다.
// 같은 사용자의 묶음이 줄을 서서 앞 요청이 남긴 기록을 뒤 요청이 본다
export abstract class TodoBatchReceiptRepositoryPort {
  // requestId가 같은 접수다. 본문까지 같은지는 TodoBatchReceipt.isFor가 가른다
  abstract findByRequest(
    userId: UserId,
    request: TodoBatchRequest,
  ): Promise<TodoBatchReceipt | null>;

  abstract insert(receipt: TodoBatchReceipt): Promise<void>;

  abstract deleteCreatedBefore(userId: UserId, cutoff: Temporal.Instant): Promise<void>;
}
