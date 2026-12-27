import type { ReportStatus as ReportStatusDto } from '@aido/api/contracts/ai/v1';
import { dateKeySchema } from '@src/shared/date/date-key';
import { toInstant } from '@src/shared/date/instant';
import { pick } from 'es-toolkit';
import { match } from 'ts-pattern';

import type { AiReportPage } from '../domains/report-page.model';
import type { ReportStatus } from '../domains/report-status.model';
import type { AiReport } from '../domains/report.model';
import type { ReportPageEnvelope, ReportResponse } from '../schemas/report-response.schema';

export function toAiReport(dto: ReportResponse): AiReport {
  return {
    ...pick(dto, ['id', 'year', 'period', 'aiSummary', 'aiTips', 'hasActivity']),
    type: dto.type,
    dateRange: {
      startDate: dateKeySchema.parse(dto.dateRange.startDate),
      endDate: dateKeySchema.parse(dto.dateRange.endDate),
    },
    stats: pick(dto.stats, [
      'totalTodos',
      'completedTodos',
      'completionRate',
      'prevCompletionRate',
      'streakDays',
      'perfectDays',
    ]),
    categoryBreakdown: dto.categoryBreakdown.map((item) => ({
      ...pick(item, ['name', 'color', 'total', 'completed', 'rate']),
      icon: item.icon ?? null,
    })),
    timePatterns: dto.timePatterns.map((item) => pick(item, ['hour', 'count'])),
    peakHour: dto.peakHour,
    dailyCompletions:
      dto.dailyCompletions?.map((day) => ({
        ...pick(day, ['total', 'completed']),
        date: dateKeySchema.parse(day.date),
      })) ?? null,
    aiContentSource: dto.aiContentSource,
    generatedAt: toInstant(dto.generatedAt),
  };
}

export function toAiReportPage({ reports, pagination }: ReportPageEnvelope): AiReportPage {
  return {
    items: reports.map(toAiReport),
    nextCursor: pagination.hasNext ? pagination.nextCursor : null,
  };
}

export function toReportStatus(dto: ReportStatusDto): ReportStatus {
  return {
    nextWeeklyAt: toInstant(dto.nextWeeklyAt),
    nextMonthlyAt: toInstant(dto.nextMonthlyAt),
    firstReport: toFirstReport(dto.firstReport),
  };
}

function toFirstReport({
  state,
  reportId,
}: ReportStatusDto['firstReport']): ReportStatus['firstReport'] {
  return match(state)
    .with('AVAILABLE', () => ({ state: 'available' }) as const)
    .with('NO_ACTIVITY', () => ({ state: 'noTodosLastWeek' }) as const)
    .with('USED', () =>
      reportId == null ? ({ state: 'used' } as const) : ({ state: 'created', reportId } as const),
    )
    .exhaustive();
}
