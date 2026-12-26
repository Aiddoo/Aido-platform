import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, count, eq } from "drizzle-orm";

import { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { todo, todoCategory } from "#api/platform/database/schema/index";

import {
  type TodoCompletionGroup,
  type TodoCompletionGroupQuery,
  TodoCompletionGroupReaderPort,
} from "../../application/ports/todo-completion-group.reader.port.js";
import { todoDateCondition } from "./drizzle-todo-read.repository.js";

@Injectable()
export class DrizzleTodoCompletionGroupReader implements TodoCompletionGroupReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  // 날짜 조건은 하루 조건을 구간 양끝으로 넓힌 것이다. 할 일의 카테고리는 외래 키가 지켜 붙여 읽어도 빠지는 할 일이 없다
  async listCompletionGroups({
    userId,
    start,
    end,
    publicOnly,
  }: TodoCompletionGroupQuery): Promise<TodoCompletionGroup[]> {
    const groups = await this.#db
      .select({
        startDate: todo.startDate,
        endDate: todo.endDate,
        completed: todo.completed,
        categoryId: todo.categoryId,
        categoryColor: todoCategory.color,
        todoCount: count(),
      })
      .from(todo)
      .innerJoin(todoCategory, eq(todo.categoryId, todoCategory.id))
      .where(
        and(
          eq(todo.userId, userId.value),
          todoDateCondition(start, end),
          publicOnly ? eq(todo.visibility, "PUBLIC") : undefined,
        ),
      )
      .groupBy(todo.startDate, todo.endDate, todo.categoryId, todoCategory.color, todo.completed);
    return groups.map((group) => ({
      ...group,
      categoryId: TodoCategoryId.reconstitute(group.categoryId),
    }));
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
