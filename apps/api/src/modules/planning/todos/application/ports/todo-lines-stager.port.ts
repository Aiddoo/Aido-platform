import type { AfterCommitTask } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoId } from "../../domain/todo-id.vo.js";
import type { CreateTodoData } from "./staged-todo-creator.port.js";

export type TodoBatchLine = Omit<CreateTodoData, "userId" | "timezone" | "seriesLimit">;

export interface StageTodoLinesCommand {
  readonly userId: UserId;
  readonly timezone: string;
  readonly lines: readonly TodoBatchLine[];
}

export interface RejectedTodoLine {
  readonly kind: "rejected";
  readonly index: number;
  readonly error: ErrorCodedException;
}

export type StagedTodoLines =
  | {
      readonly kind: "staged";
      // 입력 순서대로 담고 반복 줄은 첫 회차만 돌려준다.
      readonly todoIds: readonly TodoId[];
      readonly afterCommit: AfterCommitTask;
    }
  | RejectedTodoLine;

// 생성 잠금을 쥔 UoW에서 호출하고, 거절 시 앞서 쓴 줄도 롤백되도록 호출자가 오류를 던진다.
export abstract class TodoLinesStagerPort {
  abstract execute(command: StageTodoLinesCommand): Promise<StagedTodoLines>;
}
