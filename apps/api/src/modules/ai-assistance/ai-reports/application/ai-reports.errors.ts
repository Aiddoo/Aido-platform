import { ErrorCode } from "@aido/api/errors";

import { ApplicationException } from "#api/shared/application/application.exception";

import type { AiReportId } from "../domain/ai-report-id.vo.js";

export function aiReportNotFound(reportId: AiReportId): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1304, { reportId: reportId.value });
}

/** 지난주에 할 일이 없어 첫 리포트에 쓸 기록이 없다. 저장하지 않아 기회는 남는다 */
export function firstReportUnavailable(): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1319);
}

/** 첫 리포트를 만드는 사이에 AI 데이터 처리 동의가 없어졌다. 요청 앞의 동의는 AiDataSharingConsentGuard가 본다 */
export function reportConsentRequired(): ApplicationException {
  return new ApplicationException(ErrorCode.AI_1311);
}

/** 같은 사용자·종류·주기의 리포트가 이미 저장됐다. 생성 작업은 건너뛰고 HTTP로 나가지 않는다. */
export class DuplicateAiReportError extends Error {
  constructor() {
    super("AiReport_userId_type_year_period_key");
    this.name = DuplicateAiReportError.name;
  }
}

export function duplicateAiReport(): DuplicateAiReportError {
  return new DuplicateAiReportError();
}

/** 모델이 쓴 코치 카드에 쓸 수 있는 요약·팁이 없다. 생성 작업은 폴백 문구로 저장한다 */
export class ReportDraftRejectedError extends Error {
  constructor() {
    super("report draft has no usable insight or tips");
    this.name = ReportDraftRejectedError.name;
  }
}

export function reportDraftRejected(): ReportDraftRejectedError {
  return new ReportDraftRejectedError();
}
