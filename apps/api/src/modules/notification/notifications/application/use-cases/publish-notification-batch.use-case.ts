import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { AttachTodoTargetsUseCase } from "./attach-todo-targets.use-case.js";
import type { BatchNotificationOptions } from "./persist-batch-notification.use-case.js";
import type { SendBatchNotificationUseCase } from "./send-batch-notification.use-case.js";

interface PublishNotificationBatchDependencies {
  readonly sendBatchNotification: Pick<SendBatchNotificationUseCase, "execute">;
  readonly attachTodoTargets: Pick<AttachTodoTargetsUseCase, "execute">;
}

// 정기 알림·관리자 공지처럼 여러 사람에게 한 번에 만드는 발행이다
export class PublishNotificationBatchUseCase {
  readonly #dependencies: PublishNotificationBatchDependencies;

  constructor(dependencies: PublishNotificationBatchDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    items: CreateNotificationData[],
    options: BatchNotificationOptions = {},
  ): Promise<{ count: number }> {
    return this.#dependencies.sendBatchNotification.execute(
      await this.#dependencies.attachTodoTargets.execute(items),
      options,
    );
  }
}
