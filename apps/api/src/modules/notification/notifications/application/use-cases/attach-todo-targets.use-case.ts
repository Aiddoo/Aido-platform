import { uniq } from "es-toolkit";

import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";

import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { NotificationTodoTargetReaderPort } from "../ports/notification-todo-target.reader.port.js";

interface AttachTodoTargetsDependencies {
  readonly todoTargetReader: Pick<NotificationTodoTargetReaderPort, "listTodoTargets">;
}

/**
 * 할 일이 대상인 알림(todoId)은 metadata에 그 할 일의 주인(`todoOwnerId`)과 날짜(`todoDate`)를 더한다.
 * metadata는 알림함 응답과 push payload의 routing으로 함께 나가므로, 앱이 펼친 화면에서
 * 그 사람의 그 날짜 피드를 연다. 지워진 할 일은 더하지 않는다.
 */
export class AttachTodoTargetsUseCase {
  readonly #dependencies: AttachTodoTargetsDependencies;

  constructor(dependencies: AttachTodoTargetsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(items: readonly CreateNotificationData[]): Promise<CreateNotificationData[]> {
    const todoIds = uniq(items.flatMap((item) => (item.todoId == null ? [] : [item.todoId])));
    if (todoIds.length === 0) {
      return [...items];
    }

    const targets = await this.#dependencies.todoTargetReader.listTodoTargets(
      todoIds.map((todoId) => TodoId.reconstitute(todoId)),
    );
    return items.map((item) => {
      const target = item.todoId == null ? undefined : targets.get(item.todoId);
      if (target == null) {
        return item;
      }
      return {
        ...item,
        metadata: { ...item.metadata, todoOwnerId: target.ownerId.value, todoDate: target.date },
      };
    });
  }
}
