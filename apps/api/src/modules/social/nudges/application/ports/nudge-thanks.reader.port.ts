import type { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { CursorPage } from "#api/shared/application/cursor-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { NudgeId } from "../../domain/nudge-id.vo.js";
import type {
  NudgeInteractionTodoReadModel,
  NudgeThanksRecipientReadModel,
} from "../read-models/nudge-interaction.read-model.js";
import type { NudgeThanksCandidateQuery } from "./nudge.repository.port.js";

// 할 일 하나에서 콕을 보내 준 친구에게 감사를 전하기 전 미리보기 조회
export abstract class NudgeThanksReaderPort {
  // 받은 사람이 소유한 할 일일 때만 준다
  abstract findInteractionTodo(
    todoId: TodoId,
    ownerId: UserId,
  ): Promise<NudgeInteractionTodoReadModel | null>;
  abstract findLastReceivedNudgeId(todoId: TodoId, receiverId: UserId): Promise<NudgeId | null>;
  // 그 할 일에서 이미 감사를 전한 서로 다른 친구 수와 마지막 감사 시각
  abstract countThankedRecipients(todoId: TodoId, receiverId: UserId): Promise<number>;
  abstract findLastThankedAt(todoId: TodoId, receiverId: UserId): Promise<Temporal.Instant | null>;
  // 감사 대상(NudgeThanksCandidateQuery)을 id 내림차순으로 모두 준다
  abstract listAllThanksRecipients(
    query: NudgeThanksCandidateQuery,
  ): Promise<NudgeThanksRecipientReadModel[]>;
  // 같은 순서로 after 콕보다 id가 작은 것부터 한 쪽을 준다. 커서는 콕 id다
  abstract listThanksRecipients(
    query: NudgeThanksCandidateQuery & {
      readonly afterNudgeId: NudgeId | null;
      readonly size: number;
    },
  ): Promise<CursorPage<NudgeThanksRecipientReadModel, number>>;
  abstract countThanksRecipients(query: NudgeThanksCandidateQuery): Promise<number>;
}
