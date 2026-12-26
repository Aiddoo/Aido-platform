import { duplicateAiReport } from "#api/modules/ai-assistance/ai-reports/application/ai-reports.errors";
import { AiReportRepositoryPort } from "#api/modules/ai-assistance/ai-reports/application/ports/ai-report.repository.port";
import { AiReportId } from "#api/modules/ai-assistance/ai-reports/domain/ai-report-id.vo";
import {
  AiReport,
  type AiReportPrimitives,
} from "#api/modules/ai-assistance/ai-reports/domain/ai-report.aggregate";
import type { ReportType } from "#api/modules/ai-assistance/ai-reports/domain/ai-reports.constants";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

function copyOf(report: AiReport): AiReport {
  return AiReport.reconstitute(report.toPrimitives());
}

// Drizzle 저장소와 같은 순서(분석 시각·id 내림차순)로 나열한다
function compareLatestFirst(left: AiReport, right: AiReport): number {
  const leftPrimitives = left.toPrimitives();
  const rightPrimitives = right.toPrimitives();
  return (
    Temporal.Instant.compare(rightPrimitives.generatedAt, leftPrimitives.generatedAt) ||
    right.id.value - left.id.value
  );
}

// duplicate·saved는 "같은 주기를 다른 실행이 먼저 저장했다"·"저장한 리포트"를 확인하는 테스트용이다
export class InMemoryAiReportRepository extends AiReportRepositoryPort {
  duplicate = false;
  readonly saved: AiReportPrimitives[] = [];
  readonly #reports = new Map<number, AiReport>();
  #sequence = 0;

  constructor(reports: readonly AiReport[] = []) {
    super();
    for (const report of reports) {
      this.#reports.set(report.id.value, copyOf(report));
    }
    this.#sequence = Math.max(0, ...this.#reports.keys());
  }

  /** 테스트 준비용 저장. saved에 남기지 않는다 */
  seed(report: AiReport): void {
    this.#reports.set(report.id.value, copyOf(report));
    this.#sequence = Math.max(this.#sequence, report.id.value);
  }

  async nextId(): Promise<AiReportId> {
    this.#sequence += 1;
    return AiReportId.reconstitute(this.#sequence);
  }

  async save(report: AiReport): Promise<void> {
    const saved = report.toPrimitives();
    const duplicate = [...this.#reports.values()].some((existing) => {
      const primitives = existing.toPrimitives();
      return (
        primitives.id !== saved.id &&
        primitives.userId === saved.userId &&
        primitives.type === saved.type &&
        primitives.year === saved.year &&
        primitives.period === saved.period
      );
    });
    if (duplicate) {
      throw duplicateAiReport();
    }
    this.saved.push(saved);
    this.#reports.set(saved.id, copyOf(report));
  }

  async findByIdAndUserId(reportId: AiReportId, userId: UserId): Promise<AiReport | null> {
    const report = this.#reports.get(reportId.value);
    return report != null && report.toPrimitives().userId === userId.value ? copyOf(report) : null;
  }

  async findLatest(userId: UserId, type: ReportType): Promise<AiReport | null> {
    const [latest] = await this.listByUserId({ userId, type, afterReportId: null, limit: 1 });
    return latest ?? null;
  }

  async findEarliest(userId: UserId): Promise<AiReport | null> {
    const reports = await this.listByUserId({
      userId,
      type: null,
      afterReportId: null,
      limit: this.#reports.size,
    });
    return reports.at(-1) ?? null;
  }

  async findEarliestId(userId: UserId): Promise<AiReportId | null> {
    return (await this.findEarliest(userId))?.id ?? null;
  }

  async listByUserId(params: {
    readonly userId: UserId;
    readonly type: ReportType | null;
    readonly afterReportId: AiReportId | null;
    readonly limit: number;
  }): Promise<AiReport[]> {
    const { afterReportId } = params;
    const anchor =
      afterReportId == null ? null : await this.findByIdAndUserId(afterReportId, params.userId);
    if (afterReportId != null && anchor == null) {
      return [];
    }
    return [...this.#reports.values()]
      .filter(
        (report) =>
          report.toPrimitives().userId === params.userId.value &&
          (params.type == null || report.type === params.type) &&
          (anchor == null || compareLatestFirst(anchor, report) < 0),
      )
      .sort(compareLatestFirst)
      .slice(0, params.limit)
      .map(copyOf);
  }

  async existsForPeriod(params: {
    readonly userId: UserId;
    readonly type: ReportType;
    readonly year: number;
    readonly period: number;
  }): Promise<boolean> {
    return (
      this.duplicate ||
      [...this.#reports.values()].some((report) => {
        const primitives = report.toPrimitives();
        return (
          primitives.userId === params.userId.value &&
          primitives.type === params.type &&
          primitives.year === params.year &&
          primitives.period === params.period
        );
      })
    );
  }
}
