import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import type { TodoEngagementCounterPort } from "#api/modules/planning/todos/planning-todos.public";
import type { MutualFriendReaderPort } from "#api/modules/social/friendships/social-friendships.public";
import type {
  NudgeAvailabilityReaderPort,
  NudgeAvailabilityReadModel,
} from "#api/modules/social/nudges/social-nudges-queries.public";
import { canNudgeTodoOn, judgeNudgeThanks } from "#api/modules/social/nudges/social-nudges.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { getTodoDetailsPermissions } from "../../domain/todo-comment-permission.domain-service.js";
import type { TodoCommentAccessReaderPort } from "../ports/todo-comment-access.reader.port.js";
import type {
  TodoDetailsReadModel,
  ViewerTodoDetailsReadModel,
} from "../read-models/todo-comment.read-model.js";
import { todoNotFound } from "../todo-comments.errors.js";

export interface GetTodoDetailsQuery {
  readonly todoId: number;
  readonly viewerId: string;
  /** 보는 사람의 오늘을 정하는 시간대(X-Timezone). 콕 보내기와 같은 하루로 canNudge를 판단한다 */
  readonly timezone: string;
}

interface GetTodoDetailsDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly accessReader: Pick<TodoCommentAccessReaderPort, "findAccessibleTodoDetails">;
  readonly engagementCounter: Pick<TodoEngagementCounterPort, "recordView">;
  readonly mutualFriendReader: Pick<MutualFriendReaderPort, "isMutualFriend">;
  readonly nudgeAvailabilityReader: Pick<NudgeAvailabilityReaderPort, "listForTodos">;
  readonly clock: ClockPort;
}

const NUDGE_UNAVAILABLE: NudgeAvailabilityReadModel = { state: "UNAVAILABLE", availableAt: null };

/** 주인이 아닌 사람이 처음 열 때만 조회 수를 올린다 */
export class GetTodoDetailsUseCase {
  readonly #dependencies: GetTodoDetailsDependencies;

  constructor(dependencies: GetTodoDetailsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetTodoDetailsQuery): Promise<ViewerTodoDetailsReadModel> {
    const details = await this.#readDetails(query);
    const { todo, isOwner } = details;
    const now = this.#dependencies.clock.now();
    const today = localDateIn(now, query.timezone);
    const nudgeTodo = {
      todoId: TodoId.reconstitute(todo.id),
      completed: todo.completed,
      startDate: Temporal.PlainDate.from(todo.startDate),
      endDate: todo.endDate == null ? null : Temporal.PlainDate.from(todo.endDate),
    };
    const permissions = getTodoDetailsPermissions({
      isOwner,
      isNudgeableToday: canNudgeTodoOn(nudgeTodo, today),
      isMutualFriend: await this.#isMutualFriendOfOwner(details, query.viewerId),
      isThankable: judgeNudgeThanks({
        isTodoCompleted: todo.completed,
        todoVisibility: todo.visibility,
      }).ok,
    });
    if (isOwner) {
      return { ...details, permissions, nudgeAvailability: null };
    }
    if (!permissions.canNudge) {
      return { ...details, permissions, nudgeAvailability: NUDGE_UNAVAILABLE };
    }
    const [nudgeAvailability = NUDGE_UNAVAILABLE] =
      await this.#dependencies.nudgeAvailabilityReader.listForTodos({
        senderId: UserId.reconstitute(query.viewerId),
        todos: [nudgeTodo],
        today,
        now,
      });
    return { ...details, permissions, nudgeAvailability };
  }

  // 상세는 한쪽 수락 친구도 열 수 있지만 콕 보내기는 맞팔 친구만 받는다(SendNudgeUseCase와 같은 판정)
  async #isMutualFriendOfOwner(details: TodoDetailsReadModel, viewerId: string): Promise<boolean> {
    if (details.isOwner) {
      return false;
    }
    return this.#dependencies.mutualFriendReader.isMutualFriend(
      UserId.reconstitute(viewerId),
      UserId.reconstitute(details.todo.userId),
    );
  }

  #readDetails(query: GetTodoDetailsQuery): Promise<TodoDetailsReadModel> {
    const { unitOfWork, accessReader, engagementCounter } = this.#dependencies;
    const todoId = TodoId.reconstitute(query.todoId);
    const viewerId = UserId.reconstitute(query.viewerId);
    return unitOfWork.run(async () => {
      const details = await accessReader.findAccessibleTodoDetails(todoId, viewerId);
      if (details == null) {
        throw todoNotFound(todoId);
      }
      if (details.isOwner) {
        return details;
      }
      const view = await engagementCounter.recordView(todoId, viewerId);
      return { ...details, viewCount: view.viewCount };
    });
  }
}
