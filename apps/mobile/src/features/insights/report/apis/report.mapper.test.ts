import { reportStatusResponseSchema } from '@aido/api/contracts/ai/v1';

import { createReportStatusDto } from '../__tests__/report.fixtures';
import { reportStatusSchema } from '../domains/report-status.model';
import { reportEnvelopeSchema } from '../schemas/report-response.schema';
import { toAiReport, toAiReportPage, toReportStatus } from './report.mapper';

const reportDto = reportEnvelopeSchema.parse({
  report: {
    id: 7,
    type: 'MONTHLY',
    year: 2026,
    period: 3,
    periodLabel: '3월',
    dateRange: { startDate: '2026-03-01', endDate: '2026-03-31' },
    stats: {
      totalTodos: 40,
      completedTodos: 30,
      completionRate: 75,
      prevCompletionRate: null,
      streakDays: 4,
      perfectDays: 1,
    },
    categoryBreakdown: [{ name: '업무', color: '#FF6B6B', total: 10, completed: 8, rate: 80 }],
    dayPatterns: [{ day: 'MON', total: 6, completed: 5, rate: 83 }],
    timePatterns: [{ hour: 9, count: 5 }],
    peakHour: 9,
    aiSummary: '꾸준했어요',
    aiTips: ['아침에 몰아 하세요'],
    hasActivity: true,
    generatedAt: '2026-04-01T00:00:00.000Z',
    dailyCompletions: [{ date: '2026-03-01', total: 2, completed: 1 }],
    aiContentSource: 'TEMPLATE',
  },
}).report;

describe('toAiReportPage', () => {
  it('다음 쪽이 있으면 이어 받을 커서를 남긴다', () => {
    // When
    const page = toAiReportPage({
      reports: [reportDto],
      pagination: { hasNext: true, nextCursor: 7, size: 20 },
    });

    // Then
    expect(page.nextCursor).toBe(7);
  });

  it('다음 쪽이 없으면 이어 받을 커서를 남기지 않는다', () => {
    // When
    const page = toAiReportPage({
      reports: [reportDto],
      pagination: { hasNext: false, nextCursor: null, size: 20 },
    });

    // Then
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });
});

describe('toAiReport', () => {
  it('날마다 기록이 없는 1.16.0 전 리포트는 완벽한 날·주로 끝낸 시간이 없는 리포트로 읽는다', () => {
    // Given
    const dto = { ...reportDto, stats: { ...reportDto.stats, perfectDays: null }, peakHour: null };

    // When
    const report = toAiReport(dto);

    // Then
    expect(report.stats.perfectDays).toBeNull();
    expect(report.peakHour).toBeNull();
  });
});

describe('toReportStatus', () => {
  it('다음 리포트 도착 순간만 앱 모델로 옮긴다. 남은 날은 앱이 기기 달력으로 센다', () => {
    // Given
    const { status } = reportStatusResponseSchema.parse({
      status: {
        nextWeeklyAt: '2026-03-09T00:00:00.000Z',
        nextMonthlyAt: '2026-04-01T00:00:00.000Z',
        daysUntilWeekly: 2,
        daysUntilMonthly: 23,
        latestWeekly: null,
        latestMonthly: reportDto,
        firstReport: { state: 'AVAILABLE', reportId: null },
      },
    });

    // When
    const reportStatus = toReportStatus(status);

    // Then
    expect(reportStatusSchema.parse(reportStatus)).toEqual(reportStatus);
    expect(reportStatus).toEqual({
      nextWeeklyAt: '2026-03-09T00:00:00.000Z',
      nextMonthlyAt: '2026-04-01T00:00:00.000Z',
      firstReport: { state: 'available' },
    });
  });

  it.each([
    [
      { state: 'USED', reportId: 11 },
      { state: 'created', reportId: 11 },
    ],
    [{ state: 'USED', reportId: null }, { state: 'used' }],
    [{ state: 'NO_ACTIVITY', reportId: null }, { state: 'noTodosLastWeek' }],
    // 앱이 모르는 상태에서는 무료 만들기를 권하지 않는다
    [{ state: 'PAUSED', reportId: null }, { state: 'used' }],
  ])('첫 리포트 %j는 %j로 읽는다', (firstReport, expected) => {
    // Given
    const { status } = reportStatusResponseSchema.parse({
      status: { ...createReportStatusDto(), firstReport },
    });

    // When
    const reportStatus = toReportStatus(status);

    // Then
    expect(reportStatus.firstReport).toEqual(expected);
  });
});
