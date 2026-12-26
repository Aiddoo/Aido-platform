import type { AiDataSharingConsentVersion, SupportedLocale } from "@aido/api/vocabulary";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { buildGenerationCompletedLog } from "../../../ai-generations/application/ai-generations.log-events.js";
import { generateWithPrompt } from "../../../ai-generations/application/messages/prompt-definition.messages.js";
import type { AiGeneratorPort } from "../../../ai-generations/application/ports/ai-generator.port.js";
import type { CheckScheduledAiConsentUseCase } from "../../../ai-generations/application/use-cases/check-scheduled-ai-consent.use-case.js";
import type { AiTaskClass } from "../../../ai-generations/domain/ai-spend.domain-service.js";
import type { AiReport } from "../../domain/ai-report.aggregate.js";
import type {
  ReportAggregation,
  ReportContent,
  ReportType,
} from "../../domain/ai-reports.constants.js";
import { assembleAggregatedData } from "../../domain/report-aggregation.domain-service.js";
import type { ReportWindow } from "../../domain/report-period.domain-service.js";
import { FALLBACK_CATEGORY_NAMES } from "../messages/report-category.messages.js";
import { buildReportContext, type ReportContext } from "../messages/report-context.messages.js";
import { computePeriodLabel } from "../messages/report-period-label.messages.js";
import { reportPrompt } from "../messages/report-prompt.messages.js";
import type { AiReportRepositoryPort } from "../ports/ai-report.repository.port.js";
import type { TodoStatsReaderPort } from "../ports/todo-stats.reader.port.js";
import type { ReportDraftReadModel } from "../read-models/report-draft.read-model.js";

export interface DraftReportCommand {
  readonly owner: UserId;
  readonly timezone: string;
  readonly type: ReportType;
  readonly window: ReportWindow;
  readonly localToday: Temporal.PlainDate;
  readonly locale: SupportedLocale;
  /** 사용자가 앱에서 기다리는 첫 리포트는 배경 작업 자리·배경 중단 스위치와 나눠 interactive로 보낸다 */
  readonly taskClass: AiTaskClass;
}

interface DraftReportDependencies {
  readonly aiReportRepository: Pick<AiReportRepositoryPort, "findLatest">;
  readonly todoStatsReader: Pick<TodoStatsReaderPort, "fetchAggregationInputs">;
  readonly generator: Pick<AiGeneratorPort, "generate">;
  readonly scheduledAiConsent: Pick<CheckScheduledAiConsentUseCase, "execute">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

/**
 * 한 주기의 기록을 집계하고 AI 요약·팁을 쓴다. 저장하지 않으며, 글을 쓰지 못했을 때 어떻게 할지는 부르는 쪽이 정한다.
 * 사용자 횟수를 차감하지 않는다(AiGeneratorPort 직접 사용).
 */
export class DraftReportUseCase {
  readonly #dependencies: DraftReportDependencies;

  constructor(dependencies: DraftReportDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: DraftReportCommand): Promise<ReportDraftReadModel> {
    const { owner, type } = command;
    const [aggregation, previousReport] = await Promise.all([
      this.#aggregate(command),
      this.#dependencies.aiReportRepository.findLatest(owner, type),
    ]);
    if (!aggregation.hasActivity) {
      return { outcome: "NO_ACTIVITY", aggregation };
    }

    const consent = await this.#dependencies.scheduledAiConsent.execute(owner);
    if (!consent.allowed) {
      return { outcome: "NO_AI_CONSENT", aggregation };
    }

    const context = this.#buildContext(command, { aggregation, previousReport });
    const startedAt = this.#dependencies.clock.now().epochMilliseconds;
    try {
      const content = await this.#writeContent(command, context, consent.agreedVersion);
      return { outcome: "WRITTEN", aggregation, content };
    } catch (error) {
      const latencyMs = this.#dependencies.clock.now().epochMilliseconds - startedAt;
      return { outcome: "GENERATION_FAILED", aggregation, error, latencyMs };
    }
  }

  async #aggregate(command: DraftReportCommand): Promise<ReportAggregation> {
    const { owner, timezone, window, locale } = command;
    const { startDate, endDate, prevStartDate, prevEndDate } = window;
    const params = {
      userId: owner.value,
      startDate,
      endDate,
      prevStartDate,
      prevEndDate,
      timezone,
    };
    const inputs = await this.#dependencies.todoStatsReader.fetchAggregationInputs(params);
    return assembleAggregatedData(inputs, params, FALLBACK_CATEGORY_NAMES[locale]);
  }

  #buildContext(
    command: DraftReportCommand,
    records: {
      readonly aggregation: ReportAggregation;
      readonly previousReport: AiReport | null;
    },
  ): ReportContext {
    const { type, window, localToday, locale } = command;
    const { aggregation, previousReport } = records;
    const { year, period, periodStart, periodEnd } = window;
    return buildReportContext(
      {
        reportData: aggregation,
        type,
        periodLabel: computePeriodLabel({ type, year, period, locale, localToday }),
        // 다른 언어로 쓰인 지난 팁은 반복 판단 근거가 되지 못하고 언어를 섞게 한다.
        previousTips: previousReport?.locale === locale ? previousReport.aiTips : null,
        period: { start: periodStart, end: periodEnd },
      },
      locale,
    );
  }

  async #writeContent(
    { owner, locale, taskClass }: DraftReportCommand,
    context: ReportContext,
    agreedConsentVersion: AiDataSharingConsentVersion | null,
  ): Promise<ReportContent> {
    const definition = { ...reportPrompt, taskClass };
    const { value, meta } = await generateWithPrompt(this.#dependencies.generator, definition, {
      built: definition.build(context, locale),
      context: { context, locale },
      agreedConsentVersion,
      userId: owner,
    });
    this.#dependencies.logger.log(
      buildGenerationCompletedLog(
        {
          task: definition.id,
          promptVersion: definition.version,
          userId: owner.value,
          quotaCharged: false,
          outcome: "SUCCESS",
        },
        meta,
      ),
    );
    return { ...value, contentSource: "AI", promptVersion: definition.version };
  }
}
