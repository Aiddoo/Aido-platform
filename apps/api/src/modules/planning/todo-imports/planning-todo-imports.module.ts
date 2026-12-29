import { Module } from "@nestjs/common";

import { AccessFeatureGrantsQueriesModule } from "#api/modules/access/feature-grants/access-feature-grants-queries.module";
import { PlanningTodoCategoriesQueriesModule } from "#api/modules/planning/todo-categories/planning-todo-categories-queries.module";
import { PlanningTodosModule } from "#api/modules/planning/todos/planning-todos.module";

import { PlanningTodoCategoriesModule } from "../todo-categories/planning-todo-categories.module.js";
import { PLANNING_TODO_IMPORTS_PROVIDERS } from "./planning-todo-imports.providers.js";
import { TodoImportController } from "./presentation/http/v1/todo-import.controller.js";

@Module({
  imports: [
    AccessFeatureGrantsQueriesModule,
    PlanningTodosModule,
    PlanningTodoCategoriesModule,
    PlanningTodoCategoriesQueriesModule,
  ],
  controllers: [TodoImportController],
  providers: [...PLANNING_TODO_IMPORTS_PROVIDERS],
})
export class PlanningTodoImportsModule {}
