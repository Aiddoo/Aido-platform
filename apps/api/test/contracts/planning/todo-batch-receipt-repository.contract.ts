import type { TodoBatchReceiptRepositoryPort } from "#api/modules/planning/todos/application/ports/todo-batch-receipt.repository.port";
import { TodoBatchReceipt } from "#api/modules/planning/todos/domain/todo-batch-receipt.vo";
import { TodoBatchRequest } from "#api/modules/planning/todos/domain/todo-batch-request.vo";
import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  TODO_FIXTURE_NOW,
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";

const USER_ID = UserId.reconstitute(TODO_FIXTURE_USER_ID);
const OTHER_USER_ID = UserId.reconstitute(TODO_FIXTURE_OTHER_USER_ID);
const REQUEST_ID = "0b0f6f0e-5a55-4c0e-9b1c-0c5a6f1f2a01";
const LATER_REQUEST_ID = "0b0f6f0e-5a55-4c0e-9b1c-0c5a6f1f2a02";

function requestOf(userId: UserId, requestId: string): TodoBatchRequest {
  return TodoBatchRequest.create({ userId, requestId, canonicalBody: "[]" });
}

function receiptOf(
  userId: UserId,
  requestId: string,
  createdAt: Temporal.Instant = TODO_FIXTURE_NOW,
): TodoBatchReceipt {
  return TodoBatchReceipt.create({
    userId,
    request: requestOf(userId, requestId),
    todoIds: [30, 10, 20].map((id) => TodoId.reconstitute(id)),
    createdAt,
  });
}

export function describeTodoBatchReceiptRepositoryContract(
  createRepository: () => Promise<TodoBatchReceiptRepositoryPort>,
): void {
  describe("묶음 접수 저장소 계약", () => {
    it("남긴 접수를 할 일 순서까지 그대로 돌려주고 다른 사용자의 같은 requestId는 찾지 않는다", async () => {
      // Given
      const receipts = await createRepository();
      const saved = receiptOf(USER_ID, REQUEST_ID);
      await receipts.insert(saved);

      // When
      const found = await receipts.findByRequest(USER_ID, requestOf(USER_ID, REQUEST_ID));
      const others = await receipts.findByRequest(
        OTHER_USER_ID,
        requestOf(OTHER_USER_ID, REQUEST_ID),
      );

      // Then
      expect(found?.toPrimitives()).toEqual(saved.toPrimitives());
      expect(others).toBeNull();
    });

    it("같은 사용자의 같은 requestId를 두 번 남길 수 없고 다른 사용자는 남길 수 있다", async () => {
      // Given
      const receipts = await createRepository();
      await receipts.insert(receiptOf(USER_ID, REQUEST_ID));
      await receipts.insert(receiptOf(OTHER_USER_ID, REQUEST_ID));

      // When
      const again = receipts.insert(receiptOf(USER_ID, REQUEST_ID));

      // Then
      await expect(again).rejects.toThrow();
    });

    it("그 사용자의 기한 지난 접수만 지운다", async () => {
      // Given
      const receipts = await createRepository();
      const expiredAt = TODO_FIXTURE_NOW.subtract({ hours: 1 });
      await receipts.insert(receiptOf(USER_ID, REQUEST_ID, expiredAt));
      await receipts.insert(receiptOf(USER_ID, LATER_REQUEST_ID));
      await receipts.insert(receiptOf(OTHER_USER_ID, REQUEST_ID, expiredAt));

      // When
      await receipts.deleteCreatedBefore(USER_ID, TODO_FIXTURE_NOW);

      // Then
      expect(await receipts.findByRequest(USER_ID, requestOf(USER_ID, REQUEST_ID))).toBeNull();
      expect(
        await receipts.findByRequest(USER_ID, requestOf(USER_ID, LATER_REQUEST_ID)),
      ).not.toBeNull();
      expect(
        await receipts.findByRequest(OTHER_USER_ID, requestOf(OTHER_USER_ID, REQUEST_ID)),
      ).not.toBeNull();
    });
  });
}
