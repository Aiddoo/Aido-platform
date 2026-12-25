import { TodoItemId } from "../../domain/todo-item-id.vo.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";

export interface UpdateTodoItemInput {
  readonly todoId: number;
  readonly itemId: number;
  readonly userId: string;
  readonly data: { title?: string; completed?: boolean };
}

interface UpdateTodoItemDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
}

export class UpdateTodoItemUseCase {
  readonly #dependencies: UpdateTodoItemDependencies;

  constructor(dependencies: UpdateTodoItemDependencies) {
    this.#dependencies = dependencies;
  }

  execute({ todoId, itemId, userId, data }: UpdateTodoItemInput): Promise<TodoReadModel> {
    return this.#dependencies.applyOwnedTodoChange.execute({
      id: todoId,
      userId,
      logEvent: TodoLogEvent.ITEM_UPDATED,
      logDetails: { itemId },
      change: (todo, now) => todo.updateItem(TodoItemId.reconstitute(itemId), data, now),
    });
  }
}
