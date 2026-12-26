import { TodoTitle } from "../../../shared/domain/todo-title.vo.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";

export interface UpdateTodoTitleInput {
  readonly id: number;
  readonly userId: string;
  readonly title: string;
}

interface UpdateTodoTitleDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
}

export class UpdateTodoTitleUseCase {
  readonly #dependencies: UpdateTodoTitleDependencies;

  constructor(dependencies: UpdateTodoTitleDependencies) {
    this.#dependencies = dependencies;
  }

  execute({ id, userId, title }: UpdateTodoTitleInput): Promise<TodoReadModel> {
    return this.#dependencies.applyOwnedTodoChange.execute({
      id,
      userId,
      logEvent: TodoLogEvent.TITLE_UPDATED,
      change: (todo, now) => todo.rename(TodoTitle.create(title), now),
    });
  }
}
