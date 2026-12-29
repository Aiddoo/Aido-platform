import { createAiReportRowFixture } from "#test/fixtures/ai-assistance/ai-report-row.fixture";

import { toAiReport, toAiReportRow } from "./ai-report-row.mapper.js";

describe("toAiReport", () => {
  it("저장 형식이 맞지 않는 칸만 기본값으로 읽고 정상인 집계는 유지한다", () => {
    // Given
    const row = createAiReportRowFixture({
      stats: { totalTodos: 5 },
      categoryBreakdown: [{ name: "업무" }],
      dayPatterns: [{ day: "OTHER", total: 1, completed: 1, rate: 100 }],
      aiTips: ["첫째", 2],
      dailyCompletions: [{ date: "2026-02-30", total: 1, completed: 1 }],
      contentSource: "UNKNOWN",
    });

    // When
    const report = toAiReport(row).toPrimitives();

    // Then
    expect(report).toMatchObject({
      stats: {
        totalTodos: 0,
        completedTodos: 0,
        completionRate: 0,
        prevCompletionRate: null,
        streakDays: 0,
      },
      categoryBreakdown: [],
      dayPatterns: [],
      timePatterns: [{ hour: 9, count: 4 }],
      aiTips: [],
      dailyCompletions: null,
      contentSource: null,
    });
  });

  it("모르는 그림만 비우고 빈 날짜별 기록은 차트가 없는 옛 행과 구분한다", () => {
    // Given
    const category = { name: "운동", color: "#112233", total: 2, completed: 1, rate: 50 };
    const row = createAiReportRowFixture({
      categoryBreakdown: [{ ...category, icon: "future-icon" }],
      dayPatterns: [],
      timePatterns: [],
      dailyCompletions: [],
    });

    // When
    const report = toAiReport(row).toPrimitives();

    // Then
    expect(report).toMatchObject({
      categoryBreakdown: [{ ...category, icon: null }],
      dayPatterns: [],
      timePatterns: [],
      dailyCompletions: [],
    });
  });

  it("날짜별 기록은 달력 날짜로 복원하고 같은 날짜 문자열로 저장한다", () => {
    // Given
    const item = { date: "2024-02-29", total: 2, completed: 1 };
    const row = createAiReportRowFixture({ dailyCompletions: [item] });

    // When
    const report = toAiReport(row);

    // Then
    expect(report.toPrimitives().dailyCompletions?.[0]?.date).toBeInstanceOf(Temporal.PlainDate);
    expect(toAiReportRow(report).dailyCompletions).toEqual([item]);
  });
});
