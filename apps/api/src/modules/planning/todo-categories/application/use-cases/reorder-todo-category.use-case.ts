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

/**
 * 카테고리 재배치 use-case.
 *
 * 트랜잭션 안에서 이동 계획(사이 카테고리 시프트 + 새 순번)을 계산·적용한다. 자기 자신 대상이면 no-op.
 * 커밋 후 목록 캐시와 친구 화면 할 일 캐시를 무효화한다.
 */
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
    const { categoryId, targetCategoryId, position } = input;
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

      let plan: SortOrderMovePlan;
      if (targetCategoryId != null) {
        const target = await this.#dependencies.repository.findByIdAndUserId(
          TodoCategoryId.reconstitute(targetCategoryId),
          userId,
        );
        if (target == null) {
          throw todoCategoryNotFound(TodoCategoryId.reconstitute(targetCategoryId));
        }
        plan = planMoveRelativeTo({
          currentSortOrder: category.sortOrder,
          targetSortOrder: target.sortOrder,
          position,
        });
      } else {
        const maxSortOrder = await this.#dependencies.repository.getMaxSortOrder(userId);
        plan = planMoveToEdge({
          currentSortOrder: category.sortOrder,
          position,
          maxSortOrder,
        });
      }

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
}
