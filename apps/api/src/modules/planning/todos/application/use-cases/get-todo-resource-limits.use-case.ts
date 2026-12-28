import { TODO_LIMITS } from "@aido/api/vocabulary";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoCategoryCapacity } from "../../../shared/domain/todo-category-capacity.vo.js";
import type { TodoRepositoryPort } from "../ports/todo.repository.port.js";

export interface TodoResourceLimitsResult {
  readonly categories: { categoryId: number; activeCount: number; remainingCount: number }[];
  readonly maxPerCategory: number;
}

export interface GetTodoResourceLimitsInput {
  readonly userId: string;
  readonly categoryIds: readonly number[];
}

interface GetTodoResourceLimitsDependencies {
  readonly todoRepository: Pick<TodoRepositoryPort, "countCategoryUsages">;
}

export class GetTodoResourceLimitsUseCase {
  readonly #dependencies: GetTodoResourceLimitsDependencies;

  constructor(dependencies: GetTodoResourceLimitsDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: GetTodoResourceLimitsInput): Promise<TodoResourceLimitsResult> {
    const usages = await this.#dependencies.todoRepository.countCategoryUsages(
      UserId.reconstitute(input.userId),
      input.categoryIds.map((id) => TodoCategoryId.reconstitute(id)),
    );
    return {
      maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY,
      categories: Array.from(usages, ([categoryId, activeCount]) => ({
        categoryId,
        activeCount,
        remainingCount: TodoCategoryCapacity.create(activeCount).value,
      })),
    };
  }
}
