import { TODO_LIMITS } from "@aido/api/vocabulary";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoRepositoryPort } from "../ports/todo.repository.port.js";

export interface TodoResourceLimitResult {
  readonly activeCount?: number;
  readonly maxPerCategory: number;
}

export interface GetTodoResourceLimitInput {
  readonly userId: string;
  readonly categoryId?: number;
}

interface GetTodoResourceLimitDependencies {
  readonly todoRepository: Pick<TodoRepositoryPort, "countCategoryUsage">;
}

export class GetTodoResourceLimitUseCase {
  readonly #dependencies: GetTodoResourceLimitDependencies;

  constructor(dependencies: GetTodoResourceLimitDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: GetTodoResourceLimitInput): Promise<TodoResourceLimitResult> {
    if (input.categoryId != null) {
      const activeCount = await this.#dependencies.todoRepository.countCategoryUsage(
        UserId.reconstitute(input.userId),
        TodoCategoryId.reconstitute(input.categoryId),
      );
      return { activeCount, maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY };
    }
    return { maxPerCategory: TODO_LIMITS.MAX_PER_CATEGORY };
  }
}
