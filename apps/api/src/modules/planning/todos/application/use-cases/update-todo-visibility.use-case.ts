import type { TodoVisibility } from "@aido/api/vocabulary";

import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";

export interface UpdateTodoVisibilityInput {
  readonly id: number;
  readonly userId: string;
  readonly visibility: TodoVisibility;
}

interface UpdateTodoVisibilityDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
}

export class UpdateTodoVisibilityUseCase {
  readonly #dependencies: UpdateTodoVisibilityDependencies;

  constructor(dependencies: UpdateTodoVisibilityDependencies) {
    this.#dependencies = dependencies;
  }

  execute({ id, userId, visibility }: UpdateTodoVisibilityInput): Promise<TodoReadModel> {
    return this.#dependencies.applyOwnedTodoChange.execute({
      id,
      userId,
      logEvent: TodoLogEvent.VISIBILITY_UPDATED,
      logDetails: { visibility },
      change: (todo, now) => todo.changeVisibility(visibility, now),
    });
  }
}
