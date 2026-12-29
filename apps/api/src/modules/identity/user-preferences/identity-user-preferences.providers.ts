import type { Provider } from "@nestjs/common";

import { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import { ReminderTimezoneCachePort } from "#api/modules/notification/reminders/notification-reminders-queries.public";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { ReminderScheduleEnqueuerPort } from "./application/ports/reminder-schedule-enqueuer.port.js";
import { StreakMilestoneNotifierPort } from "./application/ports/streak-milestone-notifier.port.js";
import { TodoCompletionStatsReaderPort } from "./application/ports/todo-completion-stats.reader.port.js";
import { TodoTimezoneRebaseEnqueuerPort } from "./application/ports/todo-timezone-rebase-enqueuer.port.js";
import { UserConsentRepositoryPort } from "./application/ports/user-consent.repository.port.js";
import { UserPreferenceReaderPort } from "./application/ports/user-preference.reader.port.js";
import { UserPreferenceRepositoryPort } from "./application/ports/user-preference.repository.port.js";
import {
  UserNotificationSettingsAccessPort,
  UserSettingsProvisionerPort,
  UserStreakAccessPort,
  UserTimezoneReaderPort,
} from "./application/ports/user-settings-access.port.js";
import { UserSettingsCachePort } from "./application/ports/user-settings-cache.port.js";
import { GetAiDataSharingConsentUseCase } from "./application/use-cases/get-ai-data-sharing-consent.use-case.js";
import { GetConsentUseCase } from "./application/use-cases/get-consent.use-case.js";
import { GetPreferenceUseCase } from "./application/use-cases/get-preference.use-case.js";
import { OnTodoToggledUseCase } from "./application/use-cases/on-todo-toggled.use-case.js";
import { ReadUserPreferencesUseCase } from "./application/use-cases/read-user-preferences.use-case.js";
import { RefreshPushTimezoneUseCase } from "./application/use-cases/refresh-push-timezone.use-case.js";
import { SeedUserSettingsUseCase } from "./application/use-cases/seed-user-settings.use-case.js";
import { UpdateAiDataSharingConsentUseCase } from "./application/use-cases/update-ai-data-sharing-consent.use-case.js";
import { UpdateMarketingConsentUseCase } from "./application/use-cases/update-marketing-consent.use-case.js";
import { UpdateMarketingPushConsentUseCase } from "./application/use-cases/update-marketing-push-consent.use-case.js";
import { UpdatePreferenceUseCase } from "./application/use-cases/update-preference.use-case.js";
import { UpsertPushLocaleUseCase } from "./application/use-cases/upsert-push-locale.use-case.js";
import { UpsertPushTimezoneUseCase } from "./application/use-cases/upsert-push-timezone.use-case.js";
import { UserPreferenceReaderAdapter } from "./infrastructure/adapters/user-preference-reader.adapter.js";
import { UserSettingsAccessAdapter } from "./infrastructure/adapters/user-settings-access.adapter.js";
import { UserSettingsCacheAdapter } from "./infrastructure/adapters/user-settings-cache.adapter.js";
import { DrizzleUserConsentRepository } from "./infrastructure/persistence/drizzle-user-consent.repository.js";
import { DrizzleUserPreferenceRepository } from "./infrastructure/persistence/drizzle-user-preference.repository.js";

export const refreshPushTimezoneProvider = provideUseCase(RefreshPushTimezoneUseCase, {
  preferenceRepository: UserPreferenceRepositoryPort,
  cache: UserSettingsCachePort,
  reminderTimezoneCache: ReminderTimezoneCachePort,
  todoTimezoneRebase: TodoTimezoneRebaseEnqueuerPort,
  unitOfWork: UnitOfWorkPort,
  clock: ClockPort,
});

export const updatePreferenceProvider = provideUseCase(UpdatePreferenceUseCase, {
  preferenceRepository: UserPreferenceRepositoryPort,
  mutationLock: MutationLockPort,
  entitlement: EntitlementReaderPort,
  cache: UserSettingsCachePort,
  reminderTimezoneCache: ReminderTimezoneCachePort,
  reminderEnqueuer: ReminderScheduleEnqueuerPort,
  todoTimezoneRebase: TodoTimezoneRebaseEnqueuerPort,
  unitOfWork: UnitOfWorkPort,
  clock: ClockPort,
  logger: loggerFor(UpdatePreferenceUseCase),
});

export const upsertPushTimezoneProvider = provideUseCase(UpsertPushTimezoneUseCase, {
  preferenceRepository: UserPreferenceRepositoryPort,
  mutationLock: MutationLockPort,
  cache: UserSettingsCachePort,
  reminderTimezoneCache: ReminderTimezoneCachePort,
  todoTimezoneRebase: TodoTimezoneRebaseEnqueuerPort,
  unitOfWork: UnitOfWorkPort,
  clock: ClockPort,
});

export const IDENTITY_USER_PREFERENCES_ACCESS_PROVIDERS = [
  UserSettingsAccessAdapter,
  { provide: UserPreferenceReaderPort, useClass: UserPreferenceReaderAdapter },
  { provide: UserPreferenceRepositoryPort, useClass: DrizzleUserPreferenceRepository },
  { provide: UserConsentRepositoryPort, useClass: DrizzleUserConsentRepository },
  { provide: UserSettingsCachePort, useClass: UserSettingsCacheAdapter },
  { provide: UserSettingsProvisionerPort, useExisting: UserSettingsAccessAdapter },
  { provide: UserStreakAccessPort, useExisting: UserSettingsAccessAdapter },
  { provide: UserTimezoneReaderPort, useExisting: UserSettingsAccessAdapter },
  { provide: UserNotificationSettingsAccessPort, useExisting: UserSettingsAccessAdapter },
  upsertPushTimezoneProvider,
  provideUseCase(ReadUserPreferencesUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    cache: UserSettingsCachePort,
  }),
  provideUseCase(SeedUserSettingsUseCase, { preferenceRepository: UserPreferenceRepositoryPort }),
  provideUseCase(OnTodoToggledUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    statsReader: TodoCompletionStatsReaderPort,
    milestoneNotifier: StreakMilestoneNotifierPort,
    clock: ClockPort,
    logger: loggerFor(OnTodoToggledUseCase),
  }),
  provideUseCase(UpdateMarketingPushConsentUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    mutationLock: MutationLockPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(UpdateMarketingPushConsentUseCase),
  }),
  provideUseCase(UpsertPushLocaleUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    mutationLock: MutationLockPort,
    unitOfWork: UnitOfWorkPort,
    cache: UserSettingsCachePort,
  }),
] satisfies Provider[];

export const IDENTITY_USER_PREFERENCES_PROVIDERS = [
  ...IDENTITY_USER_PREFERENCES_ACCESS_PROVIDERS,
  refreshPushTimezoneProvider,
  updatePreferenceProvider,
  provideUseCase(GetPreferenceUseCase, {
    preferenceReader: ReadUserPreferencesUseCase,
    entitlement: EntitlementReaderPort,
  }),
  provideUseCase(GetConsentUseCase, { consentRepository: UserConsentRepositoryPort }),
  provideUseCase(GetAiDataSharingConsentUseCase, { consentRepository: UserConsentRepositoryPort }),
  provideUseCase(UpdateAiDataSharingConsentUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    mutationLock: MutationLockPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(UpdateAiDataSharingConsentUseCase),
  }),
  provideUseCase(UpdateMarketingConsentUseCase, {
    preferenceRepository: UserPreferenceRepositoryPort,
    mutationLock: MutationLockPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(UpdateMarketingConsentUseCase),
  }),
] satisfies Provider[];
