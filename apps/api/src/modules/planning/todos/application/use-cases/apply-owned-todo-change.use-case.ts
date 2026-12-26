import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoId } from "../../domain/todo-id.vo.js";
import type { Todo } from "../../domain/todo.aggregate.js";
import type { TodoCachePort } from "../ports/todo-cache.port.js";
import type { TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { TodoRepositoryPort } from "../ports/todo.repository.port.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { todoNotFound } from "../todos.errors.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import type { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyTodoEventsUseCase } from "./apply-todo-events.use-case.js";

export interface ApplyOwnedTodoChangeCommand {
  readonly id: number;
  readonly userId: string;
  readonly logEvent: (typeof TodoLogEvent)[keyof typeof TodoLogEvent];
  /** 할 일 id·사용자 id 말고 로그에 더 남길 값 */
  readonly logDetails?: Readonly<Record<string, string | number>>;
  /** 바뀌면 true, 이미 그 상태면 false다. false면 저장과 리마인더 맞추기를 건너뛴다 */
  readonly change: (todo: Todo, now: Temporal.Instant) => boolean;
}

interface ApplyOwnedTodoChangeDependencies {
  readonly todoRepository: Pick<TodoRepositoryPort, "lockByIdAndUserId" | "save">;
  readonly todoReadRepository: Pick<TodoReadRepositoryPort, "findByIdAndUserId">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly applyTodoEvents: Pick<ApplyTodoEventsUseCase, "execute">;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/**
 * 소유자가 할 일 하나를 고치는 순서. 잠그고 읽어 바꾼 뒤 저장과 리마인더 맞추기를 함께 커밋하고, 고친 할 일을 돌려준다.
 * 잠금이 더 필요하거나(카테고리·순서) 뒤따르는 일이 있는(완료) 변경은 자기 UseCase가 한다
 */
export class ApplyOwnedTodoChangeUseCase {
  readonly #dependencies: ApplyOwnedTodoChangeDependencies;

  constructor(dependencies: ApplyOwnedTodoChangeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: ApplyOwnedTodoChangeCommand): Promise<TodoReadModel> {
    const { id, userId, logEvent, logDetails, change } = command;
    const { todoRepository, unitOfWork, mutationLock, clock } = this.#dependencies;
    const todoId = TodoId.reconstitute(id);
    const ownerId = UserId.reconstitute(userId);

    await unitOfWork.run(async () => {
      await mutationLock.acquire([TodoLockKeys.todo(id)]);
      const todo = await todoRepository.lockByIdAndUserId(todoId, ownerId);
      if (todo == null) {
        throw todoNotFound(id);
      }
      if (!change(todo, clock.now())) {
        return;
      }
      await todoRepository.save(todo);
      await this.#dependencies.applyTodoEvents.execute(todo.pullDomainEvents());
    });

    this.#dependencies.logger.log({ event: logEvent, todoId: id, userId, ...logDetails });

    await this.#dependencies.todoCache.invalidateFriendTodos(ownerId);

    const response = await this.#dependencies.todoReadRepository.findByIdAndUserId(todoId, ownerId);
    if (response == null) {
      throw todoNotFound(id);
    }
    return response;
  }
}
