import type { SupportedLocale } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import {
  AiGenerationError,
  isTransientAiFailure,
  isWithheldAiFailure,
} from "../../../ai-generations/application/ai-generations.errors.js";
import {
  buildGenerationFailedLog,
  toGenerationFailure,
} from "../../../ai-generations/application/ai-generations.log-events.js";
import type { AiReport } from "../../domain/ai-report.aggregate.js";
import type {
  ReportAggregation,
  ReportContent,
  ReportType,
} from "../../domain/ai-reports.constants.js";
import {
  type ReportWindow,
  resolveLastReportWindow,
} from "../../domain/report-period.domain-service.js";
import { DuplicateAiReportError } from "../ai-reports.errors.js";
import { AiReportLogEvent } from "../ai-reports.log-events.js";
import {
  buildNoAiConsentContent,
  buildFallbackContent,
  buildNoActivityContent,
  type ReportFallbackInput,
} from "../messages/report-fallback.messages.js";
import { reportPrompt } from "../messages/report-prompt.messages.js";
import { type AiReportRepositoryPort } from "../ports/ai-report.repository.port.js";
import type { ReportDraftReadModel } from "../read-models/report-draft.read-model.js";
import { toAiReport } from "../report-draft.mapper.js";
import type { DraftReportUseCase } from "./draft-report.use-case.js";

interface GenerateReportDependencies {
  readonly aiReportRepository: Pick<AiReportRepositoryPort, "existsForPeriod" | "nextId" | "save">;
  readonly draftReport: Pick<DraftReportUseCase, "execute">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log" | "debug" | "warn" | "error">;
  readonly entitlementReader: Pick<EntitlementReaderPort, "canInTransaction">;
  readonly userMutationLock: Pick<UserMutationLockPort, "lockById">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
}

interface ReportContentOptions {
  readonly userId: string;
  readonly type: ReportType;
  readonly locale: SupportedLocale;
  readonly isFinalAttempt: boolean;
}

/** 같은 기간 리포트가 이미 있으면 만들지 않고 null을 준다 */
export class GenerateReportUseCase {
  readonly #dependencies: GenerateReportDependencies;

  constructor(dependencies: GenerateReportDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: {
    userId: string;
    timezone: string;
    type: ReportType;
    locale: SupportedLocale;
    /** 잡의 마지막 시도인지. 아니면 AI 일시 오류를 던져 잡이 다시 시도하게 한다. */
    isFinalAttempt?: boolean;
  }): Promise<AiReport | null> {
    const { userId, timezone, type, locale, isFinalAttempt = true } = input;
    const owner = UserId.reconstitute(userId);
    if (!(await this.#dependencies.entitlementReader.canInTransaction(owner, "AI_REPORT"))) {
      this.#dependencies.logger.debug({
        event: AiReportLogEvent.SKIPPED,
        userId,
        type,
        reason: "not-premium",
      });
      return null;
    }
    const localToday = localDateIn(this.#dependencies.clock.now(), timezone);

    const window = resolveLastReportWindow({ type, localToday, timezone });

    const exists = await this.#dependencies.aiReportRepository.existsForPeriod({
      userId: owner,
      type,
      year: window.year,
      period: window.period,
    });
    if (exists) {
      this.#dependencies.logger.debug({
        event: AiReportLogEvent.SKIPPED,
        userId,
        type,
        reason: "already-exists",
      });
      return null;
    }

    const draft = await this.#dependencies.draftReport.execute({
      owner,
      timezone,
      type,
      window,
      localToday,
      locale,
      taskClass: "background",
    });
    const content = this.#resolveContent(draft, { userId, type, locale, isFinalAttempt });

    // 외부 공급자 호출 뒤에만 transaction을 시작한다.
    const report = await this.#saveReport({
      userId,
      type,
      window,
      aggregation: draft.aggregation,
      content,
      locale,
    });
    if (report == null) {
      this.#dependencies.logger.debug({
        event: AiReportLogEvent.SKIPPED,
        userId,
        type,
        reason: "save-ineligible-or-duplicate",
      });
      return null;
    }
    this.#dependencies.logger.log({
      event: AiReportLogEvent.SAVED,
      reportId: report.id.value,
      userId,
      type,
      contentSource: content.contentSource,
    });

    return report;
  }

  /** 외부 공급자 호출 뒤에만 transaction을 시작한다. 그 사이 권한이 끝났거나 같은 주기를 저장했으면 null */
  async #saveReport(params: {
    readonly userId: string;
    readonly type: ReportType;
    readonly window: ReportWindow;
    readonly aggregation: ReportAggregation;
    readonly content: ReportContent;
    readonly locale: SupportedLocale;
  }): Promise<AiReport | null> {
    const { userId, type, window, aggregation, content, locale } = params;
    const { userMutationLock, entitlementReader, aiReportRepository, unitOfWork, clock } =
      this.#dependencies;
    const owner = UserId.reconstitute(userId);
    try {
      return await unitOfWork.run(async () => {
        if (
          !(await userMutationLock.lockById(owner)) ||
          !(await entitlementReader.canInTransaction(owner, "AI_REPORT"))
        ) {
          return null;
        }
        const period = { userId: owner, type, year: window.year, period: window.period };
        if (await aiReportRepository.existsForPeriod(period)) {
          return null;
        }
        const report = toAiReport({
          id: await aiReportRepository.nextId(),
          userId: owner,
          type,
          period: window,
          aggregation,
          content,
          locale,
          now: clock.now(),
        });
        await aiReportRepository.save(report);
        return report;
      });
    } catch (error) {
      if (error instanceof DuplicateAiReportError) {
        return null;
      }
      throw error;
    }
  }

  /** AI 글이 없는 초안을 통계로 채운다 */
  #resolveContent(draft: ReportDraftReadModel, options: ReportContentOptions): ReportContent {
    const { userId, type, locale } = options;
    const input: ReportFallbackInput = { reportData: draft.aggregation, type };
    return match(draft)
      .with({ outcome: "WRITTEN" }, ({ content }) => content)
      .with({ outcome: "NO_ACTIVITY" }, () => buildNoActivityContent(input, locale))
      .with({ outcome: "NO_AI_CONSENT" }, () => {
        this.#dependencies.logger.debug({ event: AiReportLogEvent.AI_SKIPPED_NO_CONSENT, userId });
        return buildNoAiConsentContent(input, locale);
      })
      .with({ outcome: "GENERATION_FAILED" }, (failed) => {
        this.#rethrowUntilFinalAttempt(failed, options);
        return buildFallbackContent(input, locale);
      })
      .exhaustive();
  }

  /** AI 일시 오류는 마지막 시도 전까지 다시 던져 잡이 다시 부르게 한다. 그 밖의 실패는 기록만 남긴다 */
  #rethrowUntilFinalAttempt(
    { error, latencyMs }: { readonly error: unknown; readonly latencyMs: number },
    { userId, isFinalAttempt }: ReportContentOptions,
  ): void {
    const { logger } = this.#dependencies;
    if (error instanceof AiGenerationError && isWithheldAiFailure(error.kind)) {
      logger.warn({
        event: AiReportLogEvent.PROVIDER_UNAVAILABLE,
        userId,
        errorType: error.kind,
      });
      return;
    }
    const failure = toGenerationFailure(error);
    const retrying = !isFinalAttempt && isTransientAiFailure(failure.errorType);
    const failedLog = buildGenerationFailedLog({
      task: reportPrompt.id,
      promptVersion: reportPrompt.version,
      userId,
      quotaCharged: false,
      ...failure,
      outcome: retrying ? "RETRYING" : "FALLBACK",
      latencyMs,
    });
    if (retrying) {
      logger.warn(failedLog);
      throw error;
    }
    logger.error(failedLog);
  }
}
