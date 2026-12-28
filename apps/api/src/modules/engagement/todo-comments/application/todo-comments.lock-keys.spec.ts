import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoCommentId } from "../domain/todo-comment-id.vo.js";
import { TodoCommentRequestId } from "../domain/todo-comment-request-id.vo.js";
import { TodoCommentLockKeys } from "./todo-comments.lock-keys.js";

// 배포가 겹치는 동안 이전 버전과 같은 잠금을 잡아야 해서 문자열을 바이트 단위로 고정한다
describe("TodoCommentLockKeys", () => {
  it("댓글·댓글 요청 잠금 키는 옮기기 전 문자열과 같다", () => {
    // Given
    const authorId = UserId.reconstitute("author-1");
    const mixedCaseId = TodoCommentRequestId.reconstitute("ABCD1234-0000-4000-8000-000000000001");

    // When
    const keys = [
      TodoCommentLockKeys.comment(TodoCommentId.reconstitute("comment-1")),
      TodoCommentLockKeys.request(authorId, TodoCommentRequestId.reconstitute("request-1")),
      TodoCommentLockKeys.request(authorId, mixedCaseId),
    ];

    // Then
    expect(keys).toEqual([
      "mutation:v1:todo-comment:comment-1",
      "mutation:v1:todo-comment-request:author-1:request-1",
      "mutation:v1:todo-comment-request:author-1:ABCD1234-0000-4000-8000-000000000001",
    ]);
  });
});
