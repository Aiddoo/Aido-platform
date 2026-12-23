import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";

import { TodoBatchRequest } from "./todo-batch-request.vo.js";

const REQUEST = {
  userId: UserId.reconstitute(TODO_FIXTURE_USER_ID),
  requestId: "0b0f6f0e-5a55-4c0e-9b1c-0c5a6f1f2a01",
  canonicalBody: '[["장보기"]]',
};

describe("TodoBatchRequest", () => {
  it("requestId의 대소문자만 다르면 같은 요청이다", () => {
    // Given
    const upperCased = { ...REQUEST, requestId: REQUEST.requestId.toUpperCase() };

    // When
    const same = TodoBatchRequest.create(REQUEST).equals(TodoBatchRequest.create(upperCased));

    // Then
    expect(same).toBe(true);
  });

  it.each([
    ["본문", { canonicalBody: '[["회의"]]' }],
    ["사용자", { userId: UserId.reconstitute(TODO_FIXTURE_OTHER_USER_ID) }],
  ])("%s이 다르면 해시가 다르다", (_name, changed) => {
    // Given
    const original = TodoBatchRequest.create(REQUEST);

    // When
    const other = TodoBatchRequest.create({ ...REQUEST, ...changed });

    // Then
    expect(other.requestHash).not.toBe(original.requestHash);
  });
});
