import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { ValueObject } from "#api/shared/domain/model/value-object";

import { TodoBatchRequest } from "./todo-batch-request.vo.js";
import { TodoId } from "./todo-id.vo.js";

export interface TodoBatchReceiptPrimitives {
  readonly userId: string;
  readonly requestId: string;
  readonly requestHash: string;
  readonly todoIds: readonly number[];
  readonly createdAt: Temporal.Instant;
}

interface TodoBatchReceiptValue {
  readonly userId: UserId;
  readonly request: TodoBatchRequest;
  // 요청 줄 순서이고 반복 줄은 첫 회차다
  readonly todoIds: readonly TodoId[];
  readonly createdAt: Temporal.Instant;
}

/** 묶음 하나를 만든 기록. 사용자 글은 두지 않고 만든 할 일 id와 본문 해시만 둔다 */
export class TodoBatchReceipt extends ValueObject<TodoBatchReceiptValue> {
  static create(value: TodoBatchReceiptValue): TodoBatchReceipt {
    return new TodoBatchReceipt({ ...value, todoIds: [...value.todoIds] });
  }

  static reconstitute(primitives: TodoBatchReceiptPrimitives): TodoBatchReceipt {
    return new TodoBatchReceipt({
      userId: UserId.reconstitute(primitives.userId),
      request: TodoBatchRequest.reconstitute({
        requestId: primitives.requestId,
        requestHash: primitives.requestHash,
      }),
      todoIds: primitives.todoIds.map((todoId) => TodoId.reconstitute(todoId)),
      createdAt: primitives.createdAt,
    });
  }

  get todoIds(): readonly TodoId[] {
    return this.value.todoIds;
  }

  isFor(request: TodoBatchRequest): boolean {
    return this.value.request.equals(request);
  }

  toPrimitives(): TodoBatchReceiptPrimitives {
    const { userId, request, todoIds, createdAt } = this.value;
    return {
      userId: userId.value,
      requestId: request.requestId,
      requestHash: request.requestHash,
      todoIds: todoIds.map((todoId) => todoId.value),
      createdAt,
    };
  }
}
