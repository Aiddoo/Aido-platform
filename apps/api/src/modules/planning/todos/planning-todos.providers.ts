import type { Provider } from "@nestjs/common";

import { UserTimezoneReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { ApplyFollowingTodosUpdateUseCase } from "#api/modules/planning/todo-series/application/use-cases/apply-following-todos-update.use-case";
import { CatchUpTodoSeriesUseCase } from "#api/modules/planning/todo-series/application/use-cases/catch-up-todo-series.use-case";
import { CheckTodoSeriesStartUseCase } from "#api/modules/planning/todo-series/application/use-cases/check-todo-series-start.use-case";
import { DeleteTodoOccurrencesUseCase } from "#api/modules/planning/todo-series/application/use-cases/delete-todo-occurrences.use-case";
import { MaterializeTodoOccurrencesUseCase } from "#api/modules/planning/todo-series/application/use-cases/materialize-todo-occurrences.use-case";
import { PublishFollowingTodosUpdateUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-following-todos-update.use-case";
import { PublishTodoSeriesStartedUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-todo-series-started.use-case";
import { PublishTodoSeriesStoppedUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-todo-series-stopped.use-case";
import { StartSeriesFromTodoUseCase } from "#api/modules/planning/todo-series/application/use-cases/start-series-from-todo.use-case";
import { StopTodoSeriesUseCase } from "#api/modules/planning/todo-series/application/use-cases/stop-todo-series.use-case";
import { UpdateFollowingTodosUseCase } from "#api/modules/planning/todo-series/application/use-cases/update-following-todos.use-case";
import { TodoSeriesRepositoryPort } from "#api/modules/planning/todo-series/planning-todo-series.public";
import { NudgeAvailabilityReaderPort } from "#api/modules/social/nudges/social-nudges-queries.public";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { DomainEventPublisherPort } from "#api/shared/application/ports/domain-event-publisher.port";
import { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { CategoryOwnershipPort } from "./application/ports/category-ownership.port.js";
import { FriendPort } from "./application/ports/friend.port.js";
import { StagedTodoBatchCreatorPort } from "./application/ports/staged-todo-batch-creator.port.js";
import { StagedTodoCreatorPort } from "./application/ports/staged-todo-creator.port.js";
import { StreakPort } from "./application/ports/streak.port.js";
import { TodoBatchReceiptRepositoryPort } from "./application/ports/todo-batch-receipt.repository.port.js";
import { TodoBulkRemoverPort } from "./application/ports/todo-bulk-remover.port.js";
import { TodoCachePort } from "./application/ports/todo-cache.port.js";
import { TodoEngagementCounterPort } from "./application/ports/todo-engagement-counter.port.js";
import { TodoLinesStagerPort } from "./application/ports/todo-lines-stager.port.js";
import { TodoNotificationPort } from "./application/ports/todo-notification.port.js";
import { TodoOccurrenceWriterPort } from "./application/ports/todo-occurrence-writer.port.js";
import { TodoReadRepositoryPort } from "./application/ports/todo-read.repository.port.js";
import { TodoReminderSchedulerPort } from "./application/ports/todo-reminder-scheduler.port.js";
import { TodoSearchReaderPort } from "./application/ports/todo-search.reader.port.js";
import { TodoViewCacheInvalidatorPort } from "./application/ports/todo-view-cache-invalidator.port.js";
import { TodoRepositoryPort } from "./application/ports/todo.repository.port.js";
import { AddTodoItemUseCase } from "./application/use-cases/add-todo-item.use-case.js";
import { ApplyOwnedTodoChangeUseCase } from "./application/use-cases/apply-owned-todo-change.use-case.js";
import { ApplyTodoCompletionEffectsUseCase } from "./application/use-cases/apply-todo-completion-effects.use-case.js";
import { ApplyTodoEventsUseCase } from "./application/use-cases/apply-todo-events.use-case.js";
import { ApplyTodoUpdateUseCase } from "./application/use-cases/apply-todo-update.use-case.js";
import { ChangeTodoCategoryUseCase } from "./application/use-cases/change-todo-category.use-case.js";
import { CreateTodoBatchUseCase } from "./application/use-cases/create-todo-batch.use-case.js";
import { CreateTodoUseCase } from "./application/use-cases/create-todo.use-case.js";
import { DeleteTodoItemUseCase } from "./application/use-cases/delete-todo-item.use-case.js";
import { DeleteTodoUseCase } from "./application/use-cases/delete-todo.use-case.js";
import { EditTodoUseCase } from "./application/use-cases/edit-todo.use-case.js";
import { GetTodoOverviewUseCase } from "./application/use-cases/get-todo-overview.use-case.js";
import { GetTodoResourceLimitsUseCase } from "./application/use-cases/get-todo-resource-limits.use-case.js";
import { GetTodoSummaryUseCase } from "./application/use-cases/get-todo-summary.use-case.js";
import { GetTodoUseCase } from "./application/use-cases/get-todo.use-case.js";
import { InvalidateTodoViewCacheUseCase } from "./application/use-cases/invalidate-todo-view-cache.use-case.js";
import { ListFriendTodosUseCase } from "./application/use-cases/list-friend-todos.use-case.js";
import { ListTodosUseCase } from "./application/use-cases/list-todos.use-case.js";
import { PublishTodoBatchCreatedUseCase } from "./application/use-cases/publish-todo-batch-created.use-case.js";
import { PublishTodoCreatedUseCase } from "./application/use-cases/publish-todo-created.use-case.js";
import { PublishTodoUpdateUseCase } from "./application/use-cases/publish-todo-update.use-case.js";
import { RebaseTodoTimezoneUseCase } from "./application/use-cases/rebase-todo-timezone.use-case.js";
import { RemoveCategoryTodosUseCase } from "./application/use-cases/remove-category-todos.use-case.js";
import { RemoveTodosUseCase } from "./application/use-cases/remove-todos.use-case.js";
import { ReorderTodoItemsUseCase } from "./application/use-cases/reorder-todo-items.use-case.js";
import { ReorderTodoUseCase } from "./application/use-cases/reorder-todo.use-case.js";
import { ResolveTodoTimezoneUseCase } from "./application/use-cases/resolve-todo-timezone.use-case.js";
import { SearchTodosUseCase } from "./application/use-cases/search-todos.use-case.js";
import { SetTodoCompletedUseCase } from "./application/use-cases/set-todo-completed.use-case.js";
import { StageTodoBatchCreationUseCase } from "./application/use-cases/stage-todo-batch-creation.use-case.js";
import { StageTodoCreationUseCase } from "./application/use-cases/stage-todo-creation.use-case.js";
import { StageTodoLinesUseCase } from "./application/use-cases/stage-todo-lines.use-case.js";
import { UpdateTodoItemUseCase } from "./application/use-cases/update-todo-item.use-case.js";
import { UpdateTodoScheduleUseCase } from "./application/use-cases/update-todo-schedule.use-case.js";
import { UpdateTodoSchedulesUseCase } from "./application/use-cases/update-todo-schedules.use-case.js";
import { UpdateTodoTitleUseCase } from "./application/use-cases/update-todo-title.use-case.js";
import { UpdateTodoVisibilityUseCase } from "./application/use-cases/update-todo-visibility.use-case.js";
import { UpdateTodoUseCase } from "./application/use-cases/update-todo.use-case.js";
import { WriteSingleTodoUseCase } from "./application/use-cases/write-single-todo.use-case.js";
import { WriteTodoSeriesUseCase } from "./application/use-cases/write-todo-series.use-case.js";
import { FriendAdapter } from "./infrastructure/adapters/friend.adapter.js";
import { StagedTodoBatchCreatorAdapter } from "./infrastructure/adapters/staged-todo-batch-creator.adapter.js";
import { StagedTodoCreatorAdapter } from "./infrastructure/adapters/staged-todo-creator.adapter.js";
import { StreakAdapter } from "./infrastructure/adapters/streak.adapter.js";
import { TodoNotificationAdapter } from "./infrastructure/adapters/todo-notification.adapter.js";
import { TodoViewCacheInvalidatorAdapter } from "./infrastructure/adapters/todo-view-cache-invalidator.adapter.js";
import { TodoTimezoneRebaseProcessor } from "./infrastructure/jobs/todo-timezone-rebase.processor.js";
import { DrizzleTodoBatchReceiptRepository } from "./infrastructure/persistence/drizzle-todo-batch-receipt.repository.js";
import { DrizzleTodoBulkRemoverAdapter } from "./infrastructure/persistence/drizzle-todo-bulk-remover.adapter.js";
import { DrizzleTodoEngagementCounterAdapter } from "./infrastructure/persistence/drizzle-todo-engagement-counter.adapter.js";
import { DrizzleTodoSearchReader } from "./infrastructure/persistence/drizzle-todo-search.reader.js";

const MUTATION = { unitOfWork: UnitOfWorkPort, mutationLock: MutationLockPort } as const;

export const PLANNING_TODOS_PROVIDERS = [
  { provide: FriendPort, useClass: FriendAdapter },
  { provide: StreakPort, useClass: StreakAdapter },
  { provide: TodoNotificationPort, useClass: TodoNotificationAdapter },
  { provide: TodoEngagementCounterPort, useClass: DrizzleTodoEngagementCounterAdapter },
  { provide: TodoBatchReceiptRepositoryPort, useClass: DrizzleTodoBatchReceiptRepository },
  { provide: TodoSearchReaderPort, useClass: DrizzleTodoSearchReader },
  { provide: TodoBulkRemoverPort, useClass: DrizzleTodoBulkRemoverAdapter },
  provideUseCase(RemoveCategoryTodosUseCase, {
    bulkRemover: TodoBulkRemoverPort,
    reminderScheduler: TodoReminderSchedulerPort,
    todoCache: TodoCachePort,
    afterCommit: AfterCommitTaskRegistryPort,
  }),
  provideUseCase(RemoveTodosUseCase, {
    bulkRemover: TodoBulkRemoverPort,
    reminderScheduler: TodoReminderSchedulerPort,
    eventPublisher: DomainEventPublisherPort,
    todoCache: TodoCachePort,
    afterCommit: AfterCommitTaskRegistryPort,
    clock: ClockPort,
  }),
  provideUseCase(WriteSingleTodoUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    categoryOwnership: CategoryOwnershipPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
  }),
  provideUseCase(WriteTodoSeriesUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoSeriesRepository: TodoSeriesRepositoryPort,
    occurrenceMaterializer: MaterializeTodoOccurrencesUseCase,
    categoryOwnership: CategoryOwnershipPort,
  }),
  provideUseCase(PublishTodoCreatedUseCase, {
    todoCache: TodoCachePort,
    logger: loggerFor(PublishTodoCreatedUseCase),
  }),
  provideUseCase(StageTodoCreationUseCase, {
    writeSingle: WriteSingleTodoUseCase,
    writeSeries: WriteTodoSeriesUseCase,
    publishCreated: PublishTodoCreatedUseCase,
    publishSeriesStarted: PublishTodoSeriesStartedUseCase,
    todoReadRepository: TodoReadRepositoryPort,
    timezoneResolver: ResolveTodoTimezoneUseCase,
  }),
  { provide: StagedTodoCreatorPort, useClass: StagedTodoCreatorAdapter },
  provideUseCase(PublishTodoBatchCreatedUseCase, {
    todoCache: TodoCachePort,
    logger: loggerFor(PublishTodoBatchCreatedUseCase),
  }),
  provideUseCase(StageTodoBatchCreationUseCase, {
    todoRepository: TodoRepositoryPort,
    occurrenceWriter: TodoOccurrenceWriterPort,
    categoryOwnership: CategoryOwnershipPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
    publishBatchCreated: PublishTodoBatchCreatedUseCase,
    clock: ClockPort,
  }),
  { provide: StagedTodoBatchCreatorPort, useClass: StagedTodoBatchCreatorAdapter },
  provideUseCase(StageTodoLinesUseCase, {
    stageBatch: StageTodoBatchCreationUseCase,
    writeSeries: WriteTodoSeriesUseCase,
    publishBatchCreated: PublishTodoBatchCreatedUseCase,
  }),
  { provide: TodoLinesStagerPort, useExisting: StageTodoLinesUseCase },
  provideUseCase(CreateTodoBatchUseCase, {
    ...MUTATION,
    afterCommit: AfterCommitTaskRegistryPort,
    receiptRepository: TodoBatchReceiptRepositoryPort,
    stageLines: StageTodoLinesUseCase,
    todoReadRepository: TodoReadRepositoryPort,
    timezoneResolver: ResolveTodoTimezoneUseCase,
    clock: ClockPort,
  }),
  provideUseCase(InvalidateTodoViewCacheUseCase, {
    todoReadRepository: TodoReadRepositoryPort,
    cache: TodoCachePort,
  }),
  { provide: TodoViewCacheInvalidatorPort, useClass: TodoViewCacheInvalidatorAdapter },
  provideUseCase(CreateTodoUseCase, { todoCreator: StagedTodoCreatorPort, ...MUTATION }),
  provideUseCase(DeleteTodoUseCase, {
    todoRepository: TodoRepositoryPort,
    deleteOccurrences: DeleteTodoOccurrencesUseCase,
    todoCache: TodoCachePort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    logger: loggerFor(DeleteTodoUseCase),
  }),
  provideUseCase(ApplyTodoUpdateUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    mutationLock: MutationLockPort,
    categoryOwnership: CategoryOwnershipPort,
  }),
  provideUseCase(PublishTodoUpdateUseCase, {
    todoCache: TodoCachePort,
    logger: loggerFor(PublishTodoUpdateUseCase),
  }),
  provideUseCase(UpdateTodoUseCase, {
    applyUpdate: ApplyTodoUpdateUseCase,
    publishUpdate: PublishTodoUpdateUseCase,
    todoReadRepository: TodoReadRepositoryPort,
    unitOfWork: UnitOfWorkPort,
    applyTodoEvents: ApplyTodoEventsUseCase,
    completionEffects: ApplyTodoCompletionEffectsUseCase,
  }),
  provideUseCase(EditTodoUseCase, {
    updateTodo: UpdateTodoUseCase,
    applyTodoUpdate: ApplyTodoUpdateUseCase,
    publishTodoUpdate: PublishTodoUpdateUseCase,
    updateFollowingTodos: UpdateFollowingTodosUseCase,
    applyFollowingTodosUpdate: ApplyFollowingTodosUpdateUseCase,
    publishFollowingTodosUpdate: PublishFollowingTodosUpdateUseCase,
    checkTodoSeriesStart: CheckTodoSeriesStartUseCase,
    startSeriesFromTodo: StartSeriesFromTodoUseCase,
    publishTodoSeriesStarted: PublishTodoSeriesStartedUseCase,
    stopTodoSeries: StopTodoSeriesUseCase,
    publishTodoSeriesStopped: PublishTodoSeriesStoppedUseCase,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    timezoneResolver: ResolveTodoTimezoneUseCase,
    applyTodoEvents: ApplyTodoEventsUseCase,
    completionEffects: ApplyTodoCompletionEffectsUseCase,
  }),
  provideUseCase(ApplyTodoCompletionEffectsUseCase, {
    mutationLock: MutationLockPort,
    todoReadRepository: TodoReadRepositoryPort,
    friendPort: FriendPort,
    todoNotification: TodoNotificationPort,
    streakPort: StreakPort,
    clock: ClockPort,
    logger: loggerFor(ApplyTodoCompletionEffectsUseCase),
  }),
  provideUseCase(AddTodoItemUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    todoCache: TodoCachePort,
    completionEffects: ApplyTodoCompletionEffectsUseCase,
    logger: loggerFor(AddTodoItemUseCase),
  }),
  provideUseCase(ApplyOwnedTodoChangeUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    todoCache: TodoCachePort,
    logger: loggerFor(ApplyOwnedTodoChangeUseCase),
  }),
  provideUseCase(ChangeTodoCategoryUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    categoryOwnership: CategoryOwnershipPort,
    todoCache: TodoCachePort,
    logger: loggerFor(ChangeTodoCategoryUseCase),
  }),
  provideUseCase(DeleteTodoItemUseCase, { applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase }),
  provideUseCase(ReorderTodoUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    todoCache: TodoCachePort,
    logger: loggerFor(ReorderTodoUseCase),
  }),
  provideUseCase(ReorderTodoItemsUseCase, { applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase }),
  provideUseCase(SetTodoCompletedUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    todoReadRepository: TodoReadRepositoryPort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    todoCache: TodoCachePort,
    completionEffects: ApplyTodoCompletionEffectsUseCase,
    logger: loggerFor(SetTodoCompletedUseCase),
  }),
  provideUseCase(UpdateTodoItemUseCase, { applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase }),
  provideUseCase(UpdateTodoScheduleUseCase, {
    applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase,
    timezoneResolver: ResolveTodoTimezoneUseCase,
  }),
  provideUseCase(UpdateTodoSchedulesUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    ...MUTATION,
    applyTodoEvents: ApplyTodoEventsUseCase,
    timezoneResolver: ResolveTodoTimezoneUseCase,
    todoCache: TodoCachePort,
    logger: loggerFor(UpdateTodoSchedulesUseCase),
  }),
  provideUseCase(UpdateTodoTitleUseCase, { applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase }),
  provideUseCase(UpdateTodoVisibilityUseCase, {
    applyOwnedTodoChange: ApplyOwnedTodoChangeUseCase,
  }),
  provideUseCase(RebaseTodoTimezoneUseCase, {
    clock: ClockPort,
    todoRepository: TodoRepositoryPort,
    seriesRepository: TodoSeriesRepositoryPort,
    ownerTimezone: UserTimezoneReaderPort,
    todoReminder: TodoReminderSchedulerPort,
    todoCache: TodoCachePort,
    ...MUTATION,
    logger: loggerFor(RebaseTodoTimezoneUseCase),
  }),
  provideUseCase(GetTodoUseCase, { todoReadRepository: TodoReadRepositoryPort }),
  provideUseCase(ListTodosUseCase, {
    todoReadRepository: TodoReadRepositoryPort,
    seriesCatchUp: CatchUpTodoSeriesUseCase,
  }),
  provideUseCase(SearchTodosUseCase, {
    searchReader: TodoSearchReaderPort,
    todoReadRepository: TodoReadRepositoryPort,
    seriesCatchUp: CatchUpTodoSeriesUseCase,
    timezoneResolver: ResolveTodoTimezoneUseCase,
    clock: ClockPort,
  }),
  provideUseCase(ListFriendTodosUseCase, {
    todoReadRepository: TodoReadRepositoryPort,
    friendPort: FriendPort,
    todoCache: TodoCachePort,
    nudgeAvailabilityReader: NudgeAvailabilityReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(GetTodoResourceLimitsUseCase, { todoRepository: TodoRepositoryPort }),
  provideUseCase(GetTodoSummaryUseCase, {
    todoReadRepository: TodoReadRepositoryPort,
    streakPort: StreakPort,
    seriesCatchUp: CatchUpTodoSeriesUseCase,
  }),
  provideUseCase(GetTodoOverviewUseCase, {
    todoReadRepository: TodoReadRepositoryPort,
    seriesRepository: TodoSeriesRepositoryPort,
    seriesCatchUp: CatchUpTodoSeriesUseCase,
  }),
  TodoTimezoneRebaseProcessor,
] satisfies Provider[];
