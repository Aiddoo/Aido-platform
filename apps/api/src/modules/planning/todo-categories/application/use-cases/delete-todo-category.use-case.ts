import type { CategoryTodoHandling } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type { RemoveCategoryTodosUseCase } from "#api/modules/planning/todos/application/use-cases/remove-category-todos.use-case";
import type { TodoCachePort } from "#api/modules/planning/todos/planning-todos.public";
import { TodoLockKeys } from "#api/modules/planning/todos/planning-todos.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { DomainEventPublisherPort } from "#api/shared/application/ports/domain-event-publisher.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import {
  type CategoryDeletionPlan,
  planCategoryDeletion,
} from "../../domain/category-deletion.domain-service.js";
import { TodoCategoryId } from "../../domain/todo-category-id.vo.js";
import type { TodoCategoryCachePort } from "../ports/todo-category-cache.port.js";
import type { TodoCategoryRepositoryPort } from "../ports/todo-category.repository.port.js";
import type { TodoCategoryDeletionReadModel } from "../read-models/todo-category-deletion.read-model.js";
import { categoryDeletionRejected, todoCategoryNotFound } from "../todo-categories.errors.js";
import { TodoCategoryLockKeys } from "../todo-categories.lock-keys.js";
import { TodoCategoryLogEvent } from "../todo-categories.log-events.js";

export interface DeleteTodoCategoryInput {
  userId: string;
  categoryId: number;
  moveToCategoryId?: number;
  /** 생략은 출시 앱(1.15.0까지)의 요청이다. 할 일이 있으면 moveToCategoryId가 필요하다 */
  todoHandling?: CategoryTodoHandling;
}

interface DeleteTodoCategoryDependencies {
  readonly repository: Pick<
    TodoCategoryRepositoryPort,
    | "findByIdAndUserId"
    | "countByUserId"
    | "countTodos"
    | "countActiveSeries"
    | "moveTodosToCategory"
    | "delete"
  >;
  readonly categoryTodos: Pick<RemoveCategoryTodosUseCase, "execute">;
  readonly cache: TodoCategoryCachePort;
  // 함께 지우기는 categoryTodos가 지운다. 옮기기는 친구 화면 할 일의 카테고리가 바뀐다
  readonly todoCache: Pick<TodoCachePort, "invalidateFriendTodos">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly mutationLock: MutationLockPort;
  readonly unitOfWork: UnitOfWorkPort;
  readonly clock: ClockPort;
  readonly eventPublisher: DomainEventPublisherPort;
  readonly logger: ApplicationLoggerPort;
}

/**
 * 카테고리를 지운다. 잠금 → 읽기 → 계획 → 실행 → 발행 순서다.
 * 할 일을 옮기거나 함께 지우는 모든 쓰기는 카테고리·정렬 잠금 아래에서 하므로 그동안 이 카테고리에
 * 할 일이 새로 들어오거나(생성·이동·반복 회차) 진행 중 규칙이 바뀌지 않는다.
 */
export class DeleteTodoCategoryUseCase {
  readonly #dependencies: DeleteTodoCategoryDependencies;

  constructor(dependencies: DeleteTodoCategoryDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: DeleteTodoCategoryInput): Promise<TodoCategoryDeletionReadModel> {
    const { unitOfWork, clock } = this.#dependencies;
    const startedAt = clock.now();
    const deletion = await unitOfWork.run(() => this.#delete(input));

    await this.#dependencies.cache.invalidate(UserId.reconstitute(input.userId));
    this.#dependencies.logger.log({
      event: TodoCategoryLogEvent.DELETED,
      userId: input.userId,
      categoryId: input.categoryId,
      todoHandling: deletion.todoHandling,
      todoCount: deletion.todoCount,
      seriesCount: deletion.seriesCount,
      durationMs: startedAt.until(clock.now()).total("milliseconds"),
    });
    return deletion;
  }

  async #delete(input: DeleteTodoCategoryInput): Promise<TodoCategoryDeletionReadModel> {
    const { repository, mutationLock, clock, eventPublisher } = this.#dependencies;
    const userId = UserId.reconstitute(input.userId);
    const categoryId = TodoCategoryId.reconstitute(input.categoryId);
    const moveToCategoryId =
      input.moveToCategoryId == null ? null : TodoCategoryId.reconstitute(input.moveToCategoryId);
    await mutationLock.acquire([
      TodoCategoryLockKeys.userCategories(input.userId),
      TodoLockKeys.sortOrder(input.userId),
    ]);

    const category = await repository.findByIdAndUserId(categoryId, userId);
    if (category == null) {
      throw todoCategoryNotFound(categoryId);
    }
    const categoryCount = await repository.countByUserId(userId);
    const todoCount = await repository.countTodos(userId, categoryId);
    const activeSeriesCount = await repository.countActiveSeries(categoryId);

    const plan = planCategoryDeletion({
      categoryId,
      categoryCount,
      todoCount: todoCount.total,
      activeSeriesCount,
      todoHandling: input.todoHandling ?? null,
      moveToCategoryId,
    });
    if (!plan.ok) {
      throw categoryDeletionRejected({
        reason: plan.reason,
        categoryId,
        moveToCategoryId,
        todoCount: todoCount.total,
      });
    }

    const result = await this.#handleTodos(plan, userId, categoryId);
    await repository.delete(categoryId);
    category.markDeleted(clock.now());
    await eventPublisher.publish(category.pullDomainEvents());
    return { ...result, todoCount: todoCount.total, seriesCount: activeSeriesCount };
  }

  #handleTodos(
    plan: Extract<CategoryDeletionPlan, { ok: true }>,
    userId: UserId,
    categoryId: TodoCategoryId,
  ): Promise<Pick<TodoCategoryDeletionReadModel, "todoHandling" | "moveToCategoryId">> {
    const { repository, categoryTodos, todoCache, afterCommit } = this.#dependencies;
    return match(plan)
      .with({ plan: "delete-empty" }, async () => ({
        todoHandling: "none" as const,
        moveToCategoryId: null,
      }))
      .with({ plan: "move" }, async ({ moveToCategoryId: targetId }) => {
        const target = await repository.findByIdAndUserId(targetId, userId);
        if (target == null) {
          throw todoCategoryNotFound(targetId);
        }
        await repository.moveTodosToCategory(userId, categoryId, targetId);
        afterCommit.register(() => todoCache.invalidateFriendTodos(userId));
        return { todoHandling: "move" as const, moveToCategoryId: targetId.value };
      })
      .with({ plan: "delete-with-todos" }, async () => {
        await categoryTodos.execute({ userId, categoryId });
        return { todoHandling: "delete" as const, moveToCategoryId: null };
      })
      .exhaustive();
  }
}
