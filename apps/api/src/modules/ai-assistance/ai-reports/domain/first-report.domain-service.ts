import { isSemanticVersionAtLeast } from "@aido/api/vocabulary";

import type { AiReportId } from "./ai-report-id.vo.js";

/** 첫 리포트를 만드는 화면이 처음 나오는 앱. 그보다 낮은 앱은 무료 사용자에게 AI_1308만 안다 */
const FIRST_REPORT_MIN_APP_VERSION = "2.0.0";

export type FirstReport =
  | { readonly state: "AVAILABLE" | "NO_ACTIVITY"; readonly reportId: null }
  | { readonly state: "USED"; readonly reportId: AiReportId };

/** 버전을 알 수 없는 요청은 오래된 앱으로 본다 */
export function supportsFirstReport(appVersion: string | undefined): boolean {
  return isSemanticVersionAtLeast(appVersion, FIRST_REPORT_MIN_APP_VERSION);
}

/** `id`는 계정에 저장된 가장 이른 리포트다. 주간 작업이 만든 것이어도 첫 리포트로 센다 */
export function usedFirstReport(id: AiReportId): FirstReport {
  return { state: "USED", reportId: id };
}

/** 저장된 리포트가 없는 계정은 지난주에 할 일이 있어야 만들 수 있다 */
export function unusedFirstReport(hasLastWeekActivity: boolean): FirstReport {
  return { state: hasLastWeekActivity ? "AVAILABLE" : "NO_ACTIVITY", reportId: null };
}
