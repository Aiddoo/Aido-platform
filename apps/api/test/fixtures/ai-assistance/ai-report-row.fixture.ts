import type { aiReport } from "#api/platform/database/schema/ai-assistance.schema";
import {
  AI_REPORT_FIXTURE_NOW,
  AI_REPORT_FIXTURE_USER_ID,
} from "#test/fixtures/ai-assistance/ai-report.fixture";

type AiReportRow = typeof aiReport.$inferSelect;

// 날짜별 기록과 카테고리 그림을 남기기 전의 JSONB를 현재 쓰기 매퍼와 독립적으로 둔다.
export function createAiReportRowFixture(overrides: Partial<AiReportRow> = {}): AiReportRow {
  return {
    id: 1,
    userId: AI_REPORT_FIXTURE_USER_ID,
    type: "WEEKLY",
    year: 2026,
    period: 10,
    stats: {
      totalTodos: 5,
      completedTodos: 4,
      completionRate: 80,
      prevCompletionRate: null,
      streakDays: 2,
    },
    categoryBreakdown: [{ name: "업무", color: "#FF0000", total: 5, completed: 4, rate: 80 }],
    dayPatterns: [{ day: "MON", total: 5, completed: 4, rate: 80 }],
    timePatterns: [{ hour: 9, count: 4 }],
    aiSummary: "한 주의 기록이에요.",
    aiTips: [],
    locale: "ko",
    hasActivity: true,
    createdAt: AI_REPORT_FIXTURE_NOW,
    generatedAt: AI_REPORT_FIXTURE_NOW,
    contentSource: null,
    promptVersion: null,
    dailyCompletions: null,
    ...overrides,
  };
}
