import { zip } from "es-toolkit";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";

import type { TodoCommentFailureEvent } from "../todo-comments.log-events.js";

interface AfterCommitTask {
  readonly failureEvent: TodoCommentFailureEvent;
  readonly context:
    | {
        readonly todoId: number;
        readonly commentId?: string;
        readonly userId?: string;
      }
    | { readonly todoCount: number };
  readonly run: () => Promise<unknown>;
}

interface SettleAfterCommitDependencies {
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

/** 커밋 뒤 할 일을 모두 돌린다. 하나가 실패해도 나머지를 하고, 커밋된 쓰기를 실패 응답으로 바꾸지 않는다 */
export class SettleAfterCommitUseCase {
  readonly #dependencies: SettleAfterCommitDependencies;

  constructor(dependencies: SettleAfterCommitDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(tasks: readonly AfterCommitTask[]): Promise<void> {
    const settled = await Promise.allSettled(tasks.map((task) => Promise.try(() => task.run())));

    for (const [task, result] of zip(tasks, settled)) {
      if (result.status === "rejected") {
        this.#dependencies.logger.warn({
          event: task.failureEvent,
          ...task.context,
          errorType: toErrorType(result.reason),
        });
      }
    }
  }
}
