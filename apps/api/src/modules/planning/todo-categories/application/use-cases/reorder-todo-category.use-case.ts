import type { ReorderPosition } from "@aido/api/vocabulary";

import type { TodoCachePort } from "#api/modules/planning/todos/planning-todos.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { type MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { type UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  planMoveRelativeTo,
  planMoveToEdge,
  type SortOrderMovePlan,
} from "#api/shared/domain/services/contiguous-sort-order";

import { TodoCategoryId } from "../../domain/todo-category-id.vo.js";
import type { TodoCategory } from "../../domain/todo-category.aggregate.js";
import { type TodoCategoryCachePort } from "../ports/todo-category-cache.port.js";
import { type TodoCategoryRepositoryPort } from "../ports/todo-category.repository.port.js";
import { todoCategoryNotFound } from "../todo-categories.errors.js";
import { TodoCategoryLockKeys } from "../todo-categories.lock-keys.js";
import { TodoCategoryLogEvent } from "../todo-categories.log-events.js";

export interface ReorderTodoCategoryInput {
  userId: string;
  categoryId: number;
  targetCategoryId?: number;
  position: ReorderPosition;
}

interface ReorderTodoCategoryDependencies {
  readonly repository: Pick<
    TodoCategoryRepositoryPort,
    "findByIdAndUserId" | "getMaxSortOrder" | "shiftSortOrders" | "save"
  >;
  readonly cache: TodoCategoryCachePort;
  // 친구 화면 할 일 캐시가 카테고리 순서를 담고 그 순서로 정렬한다
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly mutationLock: MutationLockPort;
  readonly clock: ClockPort;
  readonly unitOfWork: UnitOfWorkPort;
  readonly logger: ApplicationLoggerPort;
}

export class ReorderTodoCategoryUseCase {
  readonly #dependencies: ReorderTodoCategoryDependencies;

  constructor(dependencies: ReorderTodoCategoryDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: ReorderTodoCategoryInput): Promise<TodoCategory> {
    const { categoryId, targetCategoryId } = input;
    const userId = UserId.reconstitute(input.userId);

    const result = await this.#dependencies.unitOfWork.run(async () => {
      await this.#dependencies.mutationLock.acquire([
        TodoCategoryLockKeys.userCategories(input.userId),
      ]);

      const category = await this.#dependencies.repository.findByIdAndUserId(
        TodoCategoryId.reconstitute(categoryId),
        userId,
      );
      if (category == null) {
        throw todoCategoryNotFound(TodoCategoryId.reconstitute(categoryId));
      }

      if (categoryId === targetCategoryId) {
        return category;
      }

      const plan = await this.#planMove(category, userId, input);
      await this.#dependencies.repository.shiftSortOrders(userId, plan.shift);
      this.#dependencies.afterCommit.register(() =>
        this.#dependencies.todoCache.invalidateFriendTodos(userId),
      );
      if (category.moveTo(plan.sortOrder, this.#dependencies.clock.now())) {
        await this.#dependencies.repository.save(category);
      }
      return category;
    });

    await this.#dependencies.cache.invalidate(userId);
    this.#dependencies.logger.debug({
      event: TodoCategoryLogEvent.REORDERED,
      userId: input.userId,
      categoryId: categoryId,
    });
    return result;
  }

  async #planMove(
    { sortOrder: currentSortOrder }: TodoCategory,
    userId: UserId,
    { targetCategoryId, position }: ReorderTodoCategoryInput,
  ): Promise<SortOrderMovePlan> {
    const { repository } = this.#dependencies;
    if (targetCategoryId == null) {
      const maxSortOrder = await repository.getMaxSortOrder(userId);
      return planMoveToEdge({ currentSortOrder, position, maxSortOrder });
    }
    const target = await repository.findByIdAndUserId(
      TodoCategoryId.reconstitute(targetCategoryId),
      userId,
    );
    if (target == null) {
      throw todoCategoryNotFound(TodoCategoryId.reconstitute(targetCategoryId));
    }
    return planMoveRelativeTo({
      currentSortOrder,
      targetSortOrder: target.sortOrder,
      position,
    });
  }
}
