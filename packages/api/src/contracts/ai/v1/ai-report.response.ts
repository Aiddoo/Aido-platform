import { z } from "zod";

import { dateSchema, datetimeSchema } from "../../../common/datetime.js";
import { cursorPageSchema } from "../../../common/pagination.js";
import {
  AI_REPORT_CONTENT_SOURCES,
  AI_REPORT_TYPES,
  FIRST_REPORT_STATES,
} from "../../../vocabulary/ai.constants.js";
import { todoCategoryIconSchema } from "../../todo-category/v1/todo-category.response.js";
import { dayOfWeekSchema } from "../../todo/v1/todo.common.js";

export const reportStatsSchema = z.object({
  totalTodos: z.int().nonnegative(),
  completedTodos: z.int().nonnegative(),
  completionRate: z.number().min(0).max(100),
  prevCompletionRate: z.number().min(0).max(100).nullable(),
  streakDays: z.int().nonnegative(),
});

export const categoryBreakdownItemSchema = z.object({
  name: z.string(),
  color: z.string(),
  icon: todoCategoryIconSchema.optional().meta({
    description:
      "리포트를 만들 때의 카테고리 그림 key. 고르지 않았거나 지운 카테고리, 2.0.0 전에 만든 리포트는 null",
  }),
  total: z.int().nonnegative(),
  completed: z.int().nonnegative(),
  rate: z.number().min(0).max(100),
});

export const dayPatternItemSchema = z.object({
  day: dayOfWeekSchema,
  total: z.int().nonnegative(),
  completed: z.int().nonnegative(),
  rate: z.number().min(0).max(100),
});

export const timePatternItemSchema = z.object({
  hour: z.int().min(0).max(23),
  count: z.int().nonnegative(),
});

export const dailyCompletionItemSchema = z.object({
  date: dateSchema,
  total: z.int().nonnegative(),
  completed: z.int().nonnegative(),
});

export const reportTypeSchema = z.enum(AI_REPORT_TYPES);

export const aiReportSchema = z.object({
  id: z.number(),
  type: reportTypeSchema,
  year: z.number(),
  period: z.number(),
  periodLabel: z.string(),
  dateRange: z.object({
    startDate: dateSchema,
    endDate: dateSchema,
  }),
  stats: reportStatsSchema.extend({
    perfectDays: z.int().nonnegative().nullable().meta({
      description:
        "기간에서 할 일이 하나 이상이고 모두 끝낸 날 수(달력 물고기와 같은 규칙). 날마다 기록이 없는 1.16.0 전 리포트는 null",
    }),
  }),
  categoryBreakdown: z.array(categoryBreakdownItemSchema),
  dayPatterns: z.array(dayPatternItemSchema),
  timePatterns: z.array(timePatternItemSchema).meta({
    description: "끝낸 할 일이 있는 시간대. 많이 끝낸 시간부터, 같은 수면 이른 시간부터",
  }),
  peakHour: z.int().min(0).max(23).nullable().meta({
    description: "주로 끝낸 시간(0~23). 같은 수면 이른 시간이고 끝낸 할 일이 없으면 null",
  }),
  aiSummary: z.string(),
  aiTips: z.array(z.string()),
  hasActivity: z.boolean(),
  generatedAt: datetimeSchema,
  dailyCompletions: z.array(dailyCompletionItemSchema).nullable().optional().meta({
    description: "기간의 날마다 할 일 수와 끝낸 수(YYYY-MM-DD, 빈 날은 0). 1.16.0 전 리포트는 null",
  }),
  aiContentSource: z.enum(AI_REPORT_CONTENT_SOURCES).optional().meta({
    description:
      "aiSummary·aiTips를 쓴 곳. AI는 모델, TEMPLATE은 AI 없이 통계로 채운 글이거나 출처를 남기기 전(2026-10-25 전) 리포트",
  }),
});

export type AiReport = z.infer<typeof aiReportSchema>;

export const aiReportResponseSchema = z.object({
  report: aiReportSchema,
});

export const aiReportListResponseSchema = z.object({
  reports: z.array(aiReportSchema),
  pagination: cursorPageSchema(aiReportSchema, z.int()).shape.pagination.meta({
    description:
      "페이지네이션 정보. size는 요청한 limit이고, nextCursor를 다음 요청의 cursor에 넣으면 이어 받는다. 1.19.0부터 늘 보낸다",
  }),
});

export type AiReportListResponse = z.infer<typeof aiReportListResponseSchema>;

// 서버가 상태를 더해도 앱이 무료 만들기를 잘못 권하지 않게 모르는 값은 USED로 읽는다
export const firstReportSchema = z.object({
  state: z.enum(FIRST_REPORT_STATES).catch("USED").meta({
    description:
      "무료 첫 리포트를 만들 수 있는지. AVAILABLE이면 POST /v1/ai/reports/first로 한 번 만들 수 있고, NO_ACTIVITY는 지난주에 할 일이 없어 아직 만들 수 없다",
  }),
  reportId: z.int().positive().nullable().meta({
    description:
      "요금제와 상관없이 열리는 첫 리포트. 계정의 가장 이른 리포트이고 USED가 아니면 null",
  }),
});

// 리포트 상태 (다음 리포트 예정일)

export const reportStatusSchema = z.object({
  nextWeeklyAt: datetimeSchema,
  nextMonthlyAt: datetimeSchema,
  daysUntilWeekly: z.int().nonnegative(),
  daysUntilMonthly: z.int().nonnegative(),
  latestWeekly: aiReportSchema.nullable(),
  latestMonthly: aiReportSchema.nullable(),
  firstReport: firstReportSchema,
});

export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const reportStatusResponseSchema = z.object({
  status: reportStatusSchema,
});
