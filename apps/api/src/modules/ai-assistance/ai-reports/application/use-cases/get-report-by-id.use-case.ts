import {
  type EntitlementReaderPort,
  premiumFeatureDenied,
} from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import type { UserLocalePreferenceReaderPort } from "../../../ai-generations/application/ports/user-locale-preference.reader.port.js";
import { AiReportId } from "../../domain/ai-report-id.vo.js";
import {
  resolveFirstReport,
  supportsFirstReport,
} from "../../domain/first-report.domain-service.js";
import { aiReportNotFound } from "../ai-reports.errors.js";
import type { AiReportRepositoryPort } from "../ports/ai-report.repository.port.js";
import type { ReportDetailReadModel } from "../read-models/report-detail.read-model.js";

export interface GetReportByIdQuery {
  readonly userId: string;
  readonly reportId: number;
  readonly appVersion: string | undefined;
}

interface GetReportByIdDependencies {
  readonly aiReportRepository: Pick<AiReportRepositoryPort, "findByIdAndUserId" | "findEarliestId">;
  readonly entitlementReader: Pick<EntitlementReaderPort, "can">;
  readonly localePreferenceReader: Pick<UserLocalePreferenceReaderPort, "read">;
  readonly clock: ClockPort;
}

export class GetReportByIdUseCase {
  readonly #dependencies: GetReportByIdDependencies;

  constructor(dependencies: GetReportByIdDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(query: GetReportByIdQuery): Promise<ReportDetailReadModel> {
    const owner = UserId.reconstitute(query.userId);
    const isEntitled = await this.#dependencies.entitlementReader.can(owner, "AI_REPORT");
    if (!isEntitled && !supportsFirstReport(query.appVersion)) {
      throw premiumFeatureDenied("AI_REPORT");
    }

    const reportId = AiReportId.reconstitute(query.reportId);
    const report = await this.#dependencies.aiReportRepository.findByIdAndUserId(reportId, owner);
    if (report == null) {
      throw aiReportNotFound(reportId);
    }
    if (!isEntitled && !(await this.#isFirstReport(reportId, owner))) {
      throw premiumFeatureDenied("AI_REPORT");
    }
    const { timezone } = await this.#dependencies.localePreferenceReader.read(owner);
    return { report, localToday: localDateIn(this.#dependencies.clock.now(), timezone) };
  }

  async #isFirstReport(reportId: AiReportId, owner: UserId): Promise<boolean> {
    const earliestId = await this.#dependencies.aiReportRepository.findEarliestId(owner);
    return resolveFirstReport(earliestId).reportId?.equals(reportId) ?? false;
  }
}
