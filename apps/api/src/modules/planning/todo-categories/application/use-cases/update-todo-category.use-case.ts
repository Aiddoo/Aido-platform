import type { TodoCachePort } from "#api/modules/planning/todos/planning-todos.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { type DomainEventPublisherPort } from "#api/shared/application/ports/domain-event-publisher.port";
import { type MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { type UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoCategoryId } from "../../domain/todo-category-id.vo.js";
import type { TodoCategory } from "../../domain/todo-category.aggregate.js";
import { type TodoCategoryCachePort } from "../ports/todo-category-cache.port.js";
import { type TodoCategoryRepositoryPort } from "../ports/todo-category.repository.port.js";
import { duplicateCategoryName, todoCategoryNotFound } from "../todo-categories.errors.js";
import { TodoCategoryLockKeys } from "../todo-categories.lock-keys.js";
import { TodoCategoryLogEvent } from "../todo-categories.log-events.js";

interface UpdateTodoCategoryData {
  name?: string;
  color?: string;
  icon?: string | null;
}

export interface UpdateTodoCategoryInput {
  readonly id: number;
  readonly userId: string;
  readonly data: UpdateTodoCategoryData;
}

interface UpdateTodoCategoryDependencies {
  readonly repository: Pick<
    TodoCategoryRepositoryPort,
    "findByIdAndUserId" | "existsByUserIdAndName" | "save"
  >;
  readonly cache: TodoCategoryCachePort;
  // 친구 화면 할 일 캐시가 카테고리 이름·색·그림·순서를 함께 담는다
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly mutationLock: MutationLockPort;
  readonly unitOfWork: UnitOfWorkPort;
  readonly clock: ClockPort;
  readonly eventPublisher: DomainEventPublisherPort;
  readonly logger: ApplicationLoggerPort;
}

export class UpdateTodoCategoryUseCase {
  readonly #dependencies: UpdateTodoCategoryDependencies;

  constructor(dependencies: UpdateTodoCategoryDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: UpdateTodoCategoryInput): Promise<TodoCategory> {
    const { id, data } = input;
    const userId = UserId.reconstitute(input.userId);
    const categoryId = TodoCategoryId.reconstitute(id);
    const updated = await this.#dependencies.unitOfWork.run(async () => {
      await this.#dependencies.mutationLock.acquire([
        TodoCategoryLockKeys.userCategories(input.userId),
      ]);
      const category = await this.#dependencies.repository.findByIdAndUserId(categoryId, userId);
      if (category == null) {
        throw todoCategoryNotFound(categoryId);
      }

      if (data.name != null && data.name !== category.name.value) {
        const duplicate = await this.#dependencies.repository.existsByUserIdAndName(
          userId,
          data.name,
          categoryId,
        );
        if (duplicate) {
          throw duplicateCategoryName(data.name);
        }
      }

      const now = this.#dependencies.clock.now();
      if (!category.updateDetails(data, now)) {
        return category;
      }
      await this.#dependencies.repository.save(category);
      this.#dependencies.afterCommit.register(() =>
        this.#dependencies.todoCache.invalidateFriendTodos(userId),
      );
      await this.#dependencies.eventPublisher.publish(category.pullDomainEvents());
      return category;
    });

    await this.#dependencies.cache.invalidate(userId);
    this.#dependencies.logger.debug({
      event: TodoCategoryLogEvent.UPDATED,
      userId: input.userId,
      categoryId: id,
    });
    return updated;
  }
}
