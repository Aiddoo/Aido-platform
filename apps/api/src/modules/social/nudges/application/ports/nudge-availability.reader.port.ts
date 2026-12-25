import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NudgeableTodo } from "../../domain/nudge-eligibility.domain-service.js";
import type { NudgeAvailabilityReadModel } from "../read-models/nudge-availability.read-model.js";

export interface NudgeAvailabilityTodo extends NudgeableTodo {
  readonly todoId: TodoId;
}

export interface ListNudgeAvailabilityParams {
  readonly senderId: UserId;
  readonly todos: readonly NudgeAvailabilityTodo[];
  // 보낸 사람이 요청한 시간대의 오늘이다. 콕 보내기도 같은 오늘로 본다
  readonly today: Temporal.PlainDate;
  readonly now: Temporal.Instant;
}

// 친구의 할 일 목록에 콕 상태를 붙이는 조회다. 친구 관계는 목록을 여는 쪽이 이미 확인했다
export abstract class NudgeAvailabilityReaderPort {
  // 받은 할 일과 같은 순서·같은 길이다. 할 일 수와 상관없이 한 문장으로 읽는다
  abstract listForTodos(params: ListNudgeAvailabilityParams): Promise<NudgeAvailabilityReadModel[]>;
}
