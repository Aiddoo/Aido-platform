import type { FriendTodoReadModel, TodoPreferencesReadModel } from "./todo.read-model.js";

export interface TodoAccessReadModel {
  readonly ownerId: string;
  readonly visibility: FriendTodoReadModel["visibility"];
  readonly title: string;
}

export interface TodoDetailsReadModel {
  readonly todo: FriendTodoReadModel;
  readonly preferences: TodoPreferencesReadModel;
  readonly viewCount: number;
}
