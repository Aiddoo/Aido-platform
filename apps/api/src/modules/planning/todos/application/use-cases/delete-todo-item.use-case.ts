import { TodoItemId } from "../../domain/todo-item-id.vo.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";

export interface DeleteTodoItemInput {
  readonly todoId: number;
  readonly itemId: number;
  readonly userId: string;
}

interface DeleteTodoItemDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
}

export class DeleteTodoItemUseCase {
  readonly #dependencies: DeleteTodoItemDependencies;

  constructor(dependencies: DeleteTodoItemDependencies) {
    this.#dependencies = dependencies;
  }

  execute({ todoId, itemId, userId }: DeleteTodoItemInput): Promise<TodoReadModel> {
    return this.#dependencies.applyOwnedTodoChange.execute({
      id: todoId,
      userId,
      logEvent: TodoLogEvent.ITEM_DELETED,
      logDetails: { itemId },
      change: (todo) => todo.removeItem(TodoItemId.reconstitute(itemId)),
    });
  }
}
