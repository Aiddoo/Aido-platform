import type { ReportAggregation, ReportContent } from "../../domain/ai-reports.constants.js";

/** 저장하기 전의 리포트 초안. AI 글이 없는 세 경우도 집계는 담는다 */
export type ReportDraftReadModel = { readonly aggregation: ReportAggregation } & (
  | { readonly outcome: "WRITTEN"; readonly content: ReportContent }
  | { readonly outcome: "NO_ACTIVITY" }
  | { readonly outcome: "NO_AI_CONSENT" }
  | {
      readonly outcome: "GENERATION_FAILED";
      readonly error: unknown;
      readonly latencyMs: number;
    }
);
