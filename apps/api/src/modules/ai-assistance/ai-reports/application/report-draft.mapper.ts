import type { SupportedLocale } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { AiReportId } from "../domain/ai-report-id.vo.js";
import { AiReport } from "../domain/ai-report.aggregate.js";
import type {
  ReportAggregation,
  ReportContent,
  ReportType,
} from "../domain/ai-reports.constants.js";
import type { ReportPeriod } from "../domain/report-period.domain-service.js";

/** 집계와 글을 저장할 리포트로 묶는다 */
export function toAiReport(input: {
  readonly id: AiReportId;
  readonly userId: UserId;
  readonly type: ReportType;
  readonly period: ReportPeriod;
  readonly aggregation: ReportAggregation;
  readonly content: ReportContent;
  readonly locale: SupportedLocale;
  readonly now: Temporal.Instant;
}): AiReport {
  const { id, userId, type, period, aggregation, content, locale, now } = input;
  return AiReport.create({
    id,
    userId,
    type,
    year: period.year,
    period: period.period,
    stats: {
      totalTodos: aggregation.totalTodos,
      completedTodos: aggregation.completedTodos,
      completionRate: aggregation.completionRate,
      prevCompletionRate: aggregation.prevCompletionRate,
      streakDays: aggregation.streakDays,
    },
    categoryBreakdown: aggregation.categoryBreakdown,
    dayPatterns: aggregation.dayPatterns,
    timePatterns: aggregation.timePatterns,
    aiSummary: content.aiSummary,
    aiTips: content.aiTips,
    locale,
    hasActivity: aggregation.hasActivity,
    contentSource: content.contentSource,
    promptVersion: content.promptVersion,
    dailyCompletions: aggregation.dailyCompletions,
    now,
  });
}
