import { createHash } from "node:crypto";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { ValueObject } from "#api/shared/domain/model/value-object";

interface TodoBatchRequestValue {
  readonly requestId: string;
  readonly requestHash: string;
}

/** 앱이 묶음마다 만든 requestId와 그 본문의 해시. 응답을 받지 못해 다시 보낸 묶음을 알아본다 */
export class TodoBatchRequest extends ValueObject<TodoBatchRequestValue> {
  // canonicalBody는 부르는 쪽이 키 순서를 고정해 만든 요청 본문이다
  static create(params: {
    readonly userId: UserId;
    readonly requestId: string;
    readonly canonicalBody: string;
  }): TodoBatchRequest {
    // 사용자 id를 앞에 섞어 같은 본문의 해시를 사용자끼리 비교할 수 없게 한다
    const requestHash = createHash("sha256")
      .update(params.userId.value)
      .update("\0")
      .update(params.canonicalBody)
      .digest("hex");
    // UUID는 대소문자가 달라도 같은 값이고 PostgreSQL uuid는 소문자로 돌려준다
    return new TodoBatchRequest({ requestId: params.requestId.toLowerCase(), requestHash });
  }

  static reconstitute(value: TodoBatchRequestValue): TodoBatchRequest {
    return new TodoBatchRequest(value);
  }

  get requestId(): string {
    return this.value.requestId;
  }

  get requestHash(): string {
    return this.value.requestHash;
  }
}
