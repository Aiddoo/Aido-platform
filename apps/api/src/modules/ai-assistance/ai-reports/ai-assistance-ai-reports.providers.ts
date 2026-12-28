import type { Provider } from "@nestjs/common";

import { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import { PostgresTimezoneReader } from "#api/platform/database/postgres-timezone.reader";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { AiGeneratorPort } from "../ai-generations/application/ports/ai-generator.port.js";
import { UserLocalePreferenceReaderPort } from "../ai-generations/application/ports/user-locale-preference.reader.port.js";
import { CheckScheduledAiConsentUseCase } from "../ai-generations/application/use-cases/check-scheduled-ai-consent.use-case.js";
import { ResolveRequestLocaleUseCase } from "../ai-generations/application/use-cases/resolve-request-locale.use-case.js";
import { AiReportRepositoryPort } from "./application/ports/ai-report.repository.port.js";
import { ReportRecipientReaderPort } from "./application/ports/report-recipient.reader.port.js";
import { TodoStatsReaderPort } from "./application/ports/todo-stats.reader.port.js";
import { CreateFirstReportUseCase } from "./application/use-cases/create-first-report.use-case.js";
import { DraftReportUseCase } from "./application/use-cases/draft-report.use-case.js";
import { GenerateReportUseCase } from "./application/use-cases/generate-report.use-case.js";
import { GetReportByIdUseCase } from "./application/use-cases/get-report-by-id.use-case.js";
import { GetReportStatusUseCase } from "./application/use-cases/get-report-status.use-case.js";
import { ListReportsUseCase } from "./application/use-cases/list-reports.use-case.js";
import { ReportGenerationProcessor } from "./infrastructure/jobs/report-generation.processor.js";
import { ReportGenerationScheduler } from "./infrastructure/jobs/report-generation.scheduler.js";
import { DrizzleAiReportRepository } from "./infrastructure/persistence/drizzle-ai-report.repository.js";
import { DrizzleReportRecipientReader } from "./infrastructure/persistence/drizzle-report-recipient.reader.js";
import { DrizzleTodoStatsReader } from "./infrastructure/persistence/drizzle-todo-stats.reader.js";

export const AI_ASSISTANCE_AI_REPORTS_PROVIDERS = [
  { provide: AiReportRepositoryPort, useClass: DrizzleAiReportRepository },
  PostgresTimezoneReader,
  { provide: TodoStatsReaderPort, useClass: DrizzleTodoStatsReader },
  provideUseCase(DraftReportUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    todoStatsReader: TodoStatsReaderPort,
    generator: AiGeneratorPort,
    scheduledAiConsent: CheckScheduledAiConsentUseCase,
    clock: ClockPort,
    logger: loggerFor(DraftReportUseCase),
  }),
  provideUseCase(GenerateReportUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    draftReport: DraftReportUseCase,
    entitlementReader: EntitlementReaderPort,
    userMutationLock: UserMutationLockPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(GenerateReportUseCase),
  }),
  provideUseCase(CreateFirstReportUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    draftReport: DraftReportUseCase,
    requestLocaleResolver: ResolveRequestLocaleUseCase,
    userMutationLock: UserMutationLockPort,
    unitOfWork: UnitOfWorkPort,
    clock: ClockPort,
    logger: loggerFor(CreateFirstReportUseCase),
  }),
  provideUseCase(GetReportByIdUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    entitlementReader: EntitlementReaderPort,
    localePreferenceReader: UserLocalePreferenceReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(ListReportsUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    entitlementReader: EntitlementReaderPort,
    localePreferenceReader: UserLocalePreferenceReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(GetReportStatusUseCase, {
    aiReportRepository: AiReportRepositoryPort,
    todoStatsReader: TodoStatsReaderPort,
    entitlementReader: EntitlementReaderPort,
    localePreferenceReader: UserLocalePreferenceReaderPort,
    clock: ClockPort,
  }),
  { provide: ReportRecipientReaderPort, useClass: DrizzleReportRecipientReader },
  ReportGenerationScheduler,
  ReportGenerationProcessor,
] satisfies Provider[];
