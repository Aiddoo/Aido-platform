import { Module } from "@nestjs/common";

import { provideUseCase } from "#api/platform/di/provide-use-case";

import { TodoCategoryCachePort } from "./application/ports/todo-category-cache.port.js";
import { TodoCategoryCountReaderPort } from "./application/ports/todo-category-count.reader.port.js";
import { TodoCategoryProvisionerPort } from "./application/ports/todo-category-provisioner.port.js";
import { TodoCategoryReaderPort } from "./application/ports/todo-category.reader.port.js";
import { TodoCategoryRepositoryPort } from "./application/ports/todo-category.repository.port.js";
import { TodoCategoryCacheAdapter } from "./infrastructure/adapters/todo-category-cache.adapter.js";
import { TodoCategoryReaderAdapter } from "./infrastructure/adapters/todo-category-reader.adapter.js";
import { DrizzleTodoCategoryProvisionerAdapter } from "./infrastructure/persistence/drizzle-todo-category-provisioner.adapter.js";
import { DrizzleTodoCategoryRepository } from "./infrastructure/persistence/drizzle-todo-category.repository.js";

@Module({
  providers: [
    { provide: TodoCategoryRepositoryPort, useClass: DrizzleTodoCategoryRepository },
    provideUseCase(TodoCategoryReaderAdapter, { repository: TodoCategoryRepositoryPort }),
    { provide: TodoCategoryReaderPort, useExisting: TodoCategoryReaderAdapter },
    { provide: TodoCategoryCountReaderPort, useExisting: TodoCategoryReaderAdapter },
    { provide: TodoCategoryProvisionerPort, useClass: DrizzleTodoCategoryProvisionerAdapter },
    { provide: TodoCategoryCachePort, useClass: TodoCategoryCacheAdapter },
  ],
  exports: [
    TodoCategoryReaderPort,
    TodoCategoryCountReaderPort,
    TodoCategoryProvisionerPort,
    TodoCategoryCachePort,
  ],
})
export class PlanningTodoCategoriesQueriesModule {}
