import { TodoItemId } from "../../domain/todo-item-id.vo.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";

export interface ReorderTodoItemsInput {
  readonly todoId: number;
  readonly userId: string;
  readonly itemIds: number[];
}

interface ReorderTodoItemsDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
}

export class ReorderTodoItemsUseCase {
  readonly #dependencies: ReorderTodoItemsDependencies;

  constructor(dependencies: ReorderTodoItemsDependencies) {
    this.#dependencies = dependencies;
  }

  execute({ todoId, userId, itemIds }: ReorderTodoItemsInput): Promise<TodoReadModel> {
    return this.#dependencies.applyOwnedTodoChange.execute({
      id: todoId,
      userId,
      logEvent: TodoLogEvent.ITEMS_REORDERED,
      change: (todo, now) =>
        todo.reorderItems(
          itemIds.map((itemId) => TodoItemId.reconstitute(itemId)),
          now,
        ),
    });
  }
}
