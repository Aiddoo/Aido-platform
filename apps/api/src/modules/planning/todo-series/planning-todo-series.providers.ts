import type { Provider } from "@nestjs/common";

import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { CategoryOwnershipPort } from "../todos/application/ports/category-ownership.port.js";
import { TodoCachePort } from "../todos/application/ports/todo-cache.port.js";
import { TodoOccurrenceWriterPort } from "../todos/application/ports/todo-occurrence-writer.port.js";
import { TodoReadRepositoryPort } from "../todos/application/ports/todo-read.repository.port.js";
import { TodoReminderSchedulerPort } from "../todos/application/ports/todo-reminder-scheduler.port.js";
import { TodoRepositoryPort } from "../todos/application/ports/todo.repository.port.js";
import { ApplyTodoEventsUseCase } from "../todos/application/use-cases/apply-todo-events.use-case.js";
import { TodoSeriesCatchUpThrottlePort } from "./application/ports/todo-series-catch-up-throttle.port.js";
import { TodoSeriesOwnerPort } from "./application/ports/todo-series-owner.port.js";
import { TodoSeriesRepositoryPort } from "./application/ports/todo-series.repository.port.js";
import { ApplyFollowingTodosUpdateUseCase } from "./application/use-cases/apply-following-todos-update.use-case.js";
import { CatchUpTodoSeriesUseCase } from "./application/use-cases/catch-up-todo-series.use-case.js";
import { CheckTodoSeriesStartUseCase } from "./application/use-cases/check-todo-series-start.use-case.js";
import { DeleteTodoOccurrencesUseCase } from "./application/use-cases/delete-todo-occurrences.use-case.js";
import { GetTodoSeriesUseCase } from "./application/use-cases/get-todo-series.use-case.js";
import { MaterializeDueTodoSeriesUseCase } from "./application/use-cases/materialize-due-todo-series.use-case.js";
import { MaterializeTodoOccurrencesUseCase } from "./application/use-cases/materialize-todo-occurrences.use-case.js";
import { MaterializeTodoSeriesUseCase } from "./application/use-cases/materialize-todo-series.use-case.js";
import { PublishFollowingTodosUpdateUseCase } from "./application/use-cases/publish-following-todos-update.use-case.js";
import { PublishTodoSeriesEditUseCase } from "./application/use-cases/publish-todo-series-edit.use-case.js";
import { PublishTodoSeriesStartedUseCase } from "./application/use-cases/publish-todo-series-started.use-case.js";
import { PublishTodoSeriesStoppedUseCase } from "./application/use-cases/publish-todo-series-stopped.use-case.js";
import { RemapFollowingOccurrencesUseCase } from "./application/use-cases/remap-following-occurrences.use-case.js";
import { StartSeriesFromTodoUseCase } from "./application/use-cases/start-series-from-todo.use-case.js";
import { StopTodoSeriesUseCase } from "./application/use-cases/stop-todo-series.use-case.js";
import { UpdateFollowingTodosUseCase } from "./application/use-cases/update-following-todos.use-case.js";
import { TodoSeriesCatchUpThrottleAdapter } from "./infrastructure/adapters/todo-series-catch-up-throttle.adapter.js";
import { TodoSeriesOwnerAdapter } from "./infrastructure/adapters/todo-series-owner.adapter.js";
import { TodoSeriesMaterializationProcessor } from "./infrastructure/jobs/todo-series-materialization.processor.js";
import { TodoSeriesMaterializationScheduler } from "./infrastructure/jobs/todo-series-materialization.scheduler.js";
import { DrizzleTodoSeriesRepository } from "./infrastructure/persistence/drizzle-todo-series.repository.js";

export const PLANNING_TODO_SERIES_PROVIDERS = [
  { provide: TodoSeriesRepositoryPort, useClass: DrizzleTodoSeriesRepository },
  { provide: TodoSeriesOwnerPort, useClass: TodoSeriesOwnerAdapter },
  { provide: TodoSeriesCatchUpThrottlePort, useClass: TodoSeriesCatchUpThrottleAdapter },
  provideUseCase(PublishTodoSeriesStartedUseCase, {
    todoCache: TodoCachePort,
    logger: loggerFor(PublishTodoSeriesStartedUseCase),
  }),
  provideUseCase(PublishTodoSeriesEditUseCase, {
    todoCache: TodoCachePort,
    logger: loggerFor(PublishTodoSeriesEditUseCase),
  }),
  provideUseCase(MaterializeTodoOccurrencesUseCase, {
    todoRepository: TodoRepositoryPort,
    occurrenceWriter: TodoOccurrenceWriterPort,
    todoReminder: TodoReminderSchedulerPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
  }),
  provideUseCase(MaterializeTodoSeriesUseCase, {
    clock: ClockPort,
    seriesRepository: TodoSeriesRepositoryPort,
    materializer: MaterializeTodoOccurrencesUseCase,
    effects: PublishTodoSeriesEditUseCase,
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
  }),
  provideUseCase(CatchUpTodoSeriesUseCase, {
    clock: ClockPort,
    throttle: TodoSeriesCatchUpThrottlePort,
    seriesRepository: TodoSeriesRepositoryPort,
    seriesOwner: TodoSeriesOwnerPort,
    dueRunner: MaterializeTodoSeriesUseCase,
    logger: loggerFor(CatchUpTodoSeriesUseCase),
  }),
  provideUseCase(MaterializeDueTodoSeriesUseCase, {
    clock: ClockPort,
    seriesRepository: TodoSeriesRepositoryPort,
    seriesOwner: TodoSeriesOwnerPort,
    dueRunner: MaterializeTodoSeriesUseCase,
    alert: OperationalAlertPort,
    logger: loggerFor(MaterializeDueTodoSeriesUseCase),
  }),
  provideUseCase(GetTodoSeriesUseCase, { seriesRepository: TodoSeriesRepositoryPort }),
  provideUseCase(StopTodoSeriesUseCase, {
    todoRepository: TodoRepositoryPort,
    occurrenceWriter: TodoOccurrenceWriterPort,
    seriesRepository: TodoSeriesRepositoryPort,
    todoReminder: TodoReminderSchedulerPort,
    mutationLock: MutationLockPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
  }),
  provideUseCase(PublishTodoSeriesStoppedUseCase, {
    effects: PublishTodoSeriesEditUseCase,
    logger: loggerFor(PublishTodoSeriesStoppedUseCase),
  }),
  provideUseCase(CheckTodoSeriesStartUseCase, {
    todoRepository: TodoRepositoryPort,
    seriesRepository: TodoSeriesRepositoryPort,
  }),
  provideUseCase(StartSeriesFromTodoUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    seriesRepository: TodoSeriesRepositoryPort,
    checkStart: CheckTodoSeriesStartUseCase,
    materializer: MaterializeTodoOccurrencesUseCase,
    todoReminder: TodoReminderSchedulerPort,
    mutationLock: MutationLockPort,
  }),
  provideUseCase(RemapFollowingOccurrencesUseCase, {
    occurrenceWriter: TodoOccurrenceWriterPort,
    mutationLock: MutationLockPort,
  }),
  provideUseCase(ApplyFollowingTodosUpdateUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    occurrenceWriter: TodoOccurrenceWriterPort,
    remapOccurrences: RemapFollowingOccurrencesUseCase,
    seriesRepository: TodoSeriesRepositoryPort,
    categoryOwnership: CategoryOwnershipPort,
    materializer: MaterializeTodoOccurrencesUseCase,
    todoReminder: TodoReminderSchedulerPort,
    mutationLock: MutationLockPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
  }),
  provideUseCase(PublishFollowingTodosUpdateUseCase, {
    effects: PublishTodoSeriesEditUseCase,
    logger: loggerFor(PublishFollowingTodosUpdateUseCase),
  }),
  provideUseCase(UpdateFollowingTodosUseCase, {
    applyUpdate: ApplyFollowingTodosUpdateUseCase,
    publishUpdate: PublishFollowingTodosUpdateUseCase,
    todoReadRepository: TodoReadRepositoryPort,
    unitOfWork: UnitOfWorkPort,
  }),
  provideUseCase(DeleteTodoOccurrencesUseCase, {
    todoRepository: TodoRepositoryPort,
    occurrenceWriter: TodoOccurrenceWriterPort,
    seriesRepository: TodoSeriesRepositoryPort,
    todoReminder: TodoReminderSchedulerPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
    effects: PublishTodoSeriesEditUseCase,
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
    logger: loggerFor(DeleteTodoOccurrencesUseCase),
  }),
  TodoSeriesMaterializationScheduler,
  TodoSeriesMaterializationProcessor,
] satisfies Provider[];
