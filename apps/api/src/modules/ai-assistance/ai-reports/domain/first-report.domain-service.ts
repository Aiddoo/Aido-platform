import { isSemanticVersionAtLeast } from "@aido/api/vocabulary";

import type { AiReportId } from "./ai-report-id.vo.js";

/** 첫 리포트를 만드는 화면이 처음 나오는 앱. 그보다 낮은 앱은 무료 사용자에게 AI_1308만 안다 */
const FIRST_REPORT_MIN_APP_VERSION = "2.0.0";

export type FirstReport =
  | { readonly state: "AVAILABLE"; readonly reportId: null }
  | { readonly state: "USED"; readonly reportId: AiReportId };

/** 버전을 알 수 없는 요청은 오래된 앱으로 본다 */
export function supportsFirstReport(appVersion: string | undefined): boolean {
  return isSemanticVersionAtLeast(appVersion, FIRST_REPORT_MIN_APP_VERSION);
}

/** `earliestReportId`는 계정에 저장된 가장 이른 리포트다. 주간 작업이 만든 것이어도 첫 리포트로 센다 */
export function resolveFirstReport(earliestReportId: AiReportId | null): FirstReport {
  return earliestReportId == null
    ? { state: "AVAILABLE", reportId: null }
    : { state: "USED", reportId: earliestReportId };
}
