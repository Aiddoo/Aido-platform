import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { AiReportId } from "../../domain/ai-report-id.vo.js";
import type { AiReport } from "../../domain/ai-report.aggregate.js";
import type { ReportType } from "../../domain/ai-reports.constants.js";

/** 사용자 하나의 리포트 저장소. 같은 주기 리포트가 이미 있으면 save가 duplicateAiReport를 던진다. */
export abstract class AiReportRepositoryPort {
  abstract nextId(): Promise<AiReportId>;
  abstract save(report: AiReport): Promise<void>;
  abstract findByIdAndUserId(reportId: AiReportId, userId: UserId): Promise<AiReport | null>;
  /** 분석 시각이 가장 늦은 리포트 */
  abstract findLatest(userId: UserId, type: ReportType): Promise<AiReport | null>;
  /** 종류와 상관없이 분석 시각이 가장 이른 리포트. 같은 시각이면 id가 작은 쪽이다 */
  abstract findEarliest(userId: UserId): Promise<AiReport | null>;
  /** findEarliest와 같은 리포트의 id만 읽는다. 본문이 필요 없는 상태·열람 판정이 쓴다 */
  abstract findEarliestId(userId: UserId): Promise<AiReportId | null>;
  /**
   * 분석 시각·id 내림차순. type이 null이면 두 종류를 함께 주고, afterReportId가 있으면 그 리포트 뒤부터다.
   * 그 리포트가 없거나 다른 사용자의 것이면 빈 배열이다
   */
  abstract listByUserId(params: {
    readonly userId: UserId;
    readonly type: ReportType | null;
    readonly afterReportId: AiReportId | null;
    readonly limit: number;
  }): Promise<AiReport[]>;
  abstract existsForPeriod(params: {
    readonly userId: UserId;
    readonly type: ReportType;
    readonly year: number;
    readonly period: number;
  }): Promise<boolean>;
}
