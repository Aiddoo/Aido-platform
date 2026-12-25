import type { SupportedLocale } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import {
  accessUserNotFound,
  premiumFeatureDenied,
} from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import { describeGenerationFailure } from "../../../ai-generations/application/ai-generation-failure.mapper.js";
import { generationFailed } from "../../../ai-generations/application/ai-generations.errors.js";
import { buildGenerationFailedLog } from "../../../ai-generations/application/ai-generations.log-events.js";
import type { ResolveRequestLocaleUseCase } from "../../../ai-generations/application/use-cases/resolve-request-locale.use-case.js";
import type { AiReport } from "../../domain/ai-report.aggregate.js";
import type { ReportContent } from "../../domain/ai-reports.constants.js";
import { supportsFirstReport } from "../../domain/first-report.domain-service.js";
import { resolveLastReportWindow } from "../../domain/report-period.domain-service.js";
import { firstReportUnavailable, reportConsentRequired } from "../ai-reports.errors.js";
import { AiReportLogEvent } from "../ai-reports.log-events.js";
import { reportPrompt } from "../messages/report-prompt.messages.js";
import type { AiReportRepositoryPort } from "../ports/ai-report.repository.port.js";
import type { ReportDetailReadModel } from "../read-models/report-detail.read-model.js";
import type { ReportDraftReadModel } from "../read-models/report-draft.read-model.js";
import { toAiReport } from "../report-draft.mapper.js";
import type { DraftReportUseCase } from "./draft-report.use-case.js";

export interface CreateFirstReportCommand {
  readonly userId: string;
  readonly timezone: string | undefined;
  readonly requestedLocale: SupportedLocale | null;
  readonly appVersion: string | undefined;
}

interface CreateFirstReportDependencies {
  readonly aiReportRepository: Pick<AiReportRepositoryPort, "findEarliest" | "nextId" | "save">;
  readonly draftReport: Pick<DraftReportUseCase, "execute">;
  readonly requestLocaleResolver: Pick<ResolveRequestLocaleUseCase, "execute">;
  readonly userMutationLock: Pick<UserMutationLockPort, "lockById">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log" | "warn" | "error">;
}

/**
 * 계정의 첫 리포트를 지난주 기록으로 한 번 만든다. 요금제를 보지 않고, 이미 리포트가 있으면 가장 이른 것을 돌려준다.
 * 글을 쓰지 못하면 아무것도 저장하지 않아 기회가 남는다. 통계로 채운 글을 저장하면 한 번뿐인 기회를 써 버린다.
 */
export class CreateFirstReportUseCase {
  readonly #dependencies: CreateFirstReportDependencies;

  constructor(dependencies: CreateFirstReportDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: CreateFirstReportCommand): Promise<ReportDetailReadModel> {
    if (!supportsFirstReport(command.appVersion)) {
      throw premiumFeatureDenied("AI_REPORT");
    }
    const { aiReportRepository, draftReport, requestLocaleResolver, clock } = this.#dependencies;
    const owner = UserId.reconstitute(command.userId);
    const { timezone, locale } = await requestLocaleResolver.execute(owner, command);
    const localToday = localDateIn(clock.now(), timezone);

    const existing = await aiReportRepository.findEarliest(owner);
    if (existing != null) {
      return { report: existing, localToday };
    }

    const type = "WEEKLY";
    const window = resolveLastReportWindow({ type, localToday, timezone });
    const draft = await draftReport.execute({
      owner,
      timezone,
      type,
      window,
      localToday,
      locale,
      taskClass: "interactive",
    });
    const content = this.#requireContent(draft, command.userId);

    const report = await this.#saveUnlessExists(owner, async () =>
      toAiReport({
        id: await aiReportRepository.nextId(),
        userId: owner,
        type,
        period: window,
        aggregation: draft.aggregation,
        content,
        locale,
        now: clock.now(),
      }),
    );
    return { report, localToday };
  }

  #requireContent(draft: ReportDraftReadModel, userId: string): ReportContent {
    return match(draft)
      .with({ outcome: "WRITTEN" }, ({ content }) => content)
      .with({ outcome: "NO_ACTIVITY" }, () => {
        throw firstReportUnavailable();
      })
      .with({ outcome: "NO_AI_CONSENT" }, () => {
        throw reportConsentRequired();
      })
      .with({ outcome: "GENERATION_FAILED" }, ({ error, latencyMs }) => {
        const failure = describeGenerationFailure(error);
        const { errorCode } = failure;
        this.#dependencies.logger.error(
          buildGenerationFailedLog({
            task: reportPrompt.id,
            promptVersion: reportPrompt.version,
            userId,
            quotaCharged: false,
            ...failure,
            outcome: "FAILED",
            latencyMs,
          }),
        );
        this.#dependencies.logger.warn({
          event: AiReportLogEvent.FIRST_REPORT_FAILED,
          userId,
          errorCode,
        });
        throw generationFailed(errorCode, error);
      })
      .exhaustive();
  }

  /** AI 응답을 기다리는 사이 다른 요청이나 주간 작업이 먼저 저장했으면 그 리포트를 돌려준다 */
  async #saveUnlessExists(owner: UserId, createReport: () => Promise<AiReport>): Promise<AiReport> {
    const { aiReportRepository, userMutationLock, unitOfWork, logger } = this.#dependencies;
    const { report, isCreated } = await unitOfWork.run(async () => {
      if (!(await userMutationLock.lockById(owner))) {
        throw accessUserNotFound(owner.value);
      }
      // 두 요청의 시간대가 다르거나 월요일 0시에 걸치면 "지난주"가 달라 유일 key만으로는 두 건이 생긴다
      const earliest = await aiReportRepository.findEarliest(owner);
      if (earliest != null) {
        return { report: earliest, isCreated: false };
      }
      const created = await createReport();
      await aiReportRepository.save(created);
      return { report: created, isCreated: true };
    });
    if (isCreated) {
      logger.log({
        event: AiReportLogEvent.FIRST_REPORT_COMPLETED,
        reportId: report.id.value,
        userId: owner.value,
      });
    }
    return report;
  }
}
