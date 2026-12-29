import { DAYS_OF_WEEK, resolveSupportedLocale, TODO_CATEGORY_ICONS } from "@aido/api/vocabulary";
import { z } from "zod";

import type { aiReport } from "#api/platform/database/schema/ai-assistance.schema";

import { AiReport } from "../../domain/ai-report.aggregate.js";
import { REPORT_CONTENT_SOURCES } from "../../domain/ai-reports.constants.js";

type AiReportRow = typeof aiReport.$inferSelect;
type AiReportInsertRow = typeof aiReport.$inferInsert;

const countSchema = z.int().nonnegative();
const rateSchema = z.number().min(0).max(100);
const counts = { total: countSchema, completed: countSchema };
const statsSchema = z
  .object({
    totalTodos: countSchema,
    completedTodos: countSchema,
    completionRate: rateSchema,
    prevCompletionRate: rateSchema.nullable(),
    streakDays: countSchema,
  })
  .catch({
    totalTodos: 0,
    completedTodos: 0,
    completionRate: 0,
    prevCompletionRate: null,
    streakDays: 0,
  });
const categoryBreakdownSchema = z
  .array(
    z.object({
      name: z.string(),
      color: z.string(),
      // 2.0.0 전에는 그림을 저장하지 않았다.
      icon: z.enum(TODO_CATEGORY_ICONS).nullable().catch(null),
      ...counts,
      rate: rateSchema,
    }),
  )
  .catch([]);
const dayPatternsSchema = z
  .array(z.object({ day: z.enum(DAYS_OF_WEEK), ...counts, rate: rateSchema }))
  .catch([]);
const timePatternsSchema = z
  .array(z.object({ hour: z.int().min(0).max(23), count: countSchema }))
  .catch([]);
const aiTipsSchema = z.array(z.string()).catch([]);
const contentSourceSchema = z.enum(REPORT_CONTENT_SOURCES).nullable().catch(null);
// 1.16.0 전 행과 날짜별 기록을 읽지 못한 행은 차트를 숨긴다.
const dailyCompletionsSchema = z
  .array(
    z.object({
      date: z.iso.date().transform((date) => Temporal.PlainDate.from(date)),
      ...counts,
    }),
  )
  .nullable()
  .catch(null);

export function toAiReport(row: AiReportRow): AiReport {
  return AiReport.reconstitute({
    id: row.id,
    userId: row.userId,
    type: row.type,
    year: row.year,
    period: row.period,
    stats: statsSchema.parse(row.stats),
    categoryBreakdown: categoryBreakdownSchema.parse(row.categoryBreakdown),
    dayPatterns: dayPatternsSchema.parse(row.dayPatterns),
    timePatterns: timePatternsSchema.parse(row.timePatterns),
    aiSummary: row.aiSummary,
    aiTips: aiTipsSchema.parse(row.aiTips),
    locale: resolveSupportedLocale(row.locale),
    hasActivity: row.hasActivity,
    generatedAt: row.generatedAt,
    contentSource: contentSourceSchema.parse(row.contentSource),
    promptVersion: row.promptVersion,
    dailyCompletions: dailyCompletionsSchema.parse(row.dailyCompletions),
  });
}

export function toAiReportRow(report: AiReport): AiReportInsertRow {
  const { dailyCompletions, ...primitives } = report.toPrimitives();
  return {
    ...primitives,
    dailyCompletions:
      dailyCompletions?.map((item) => ({ ...item, date: item.date.toString() })) ?? null,
  };
}
