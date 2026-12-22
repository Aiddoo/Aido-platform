import { type InfiniteData, queryOptions } from '@tanstack/react-query';

import type { AiReportPage } from '../domains/report-page.model';
import type { ReportStatus } from '../domains/report-status.model';
import type { AiReport, ReportType } from '../domains/report.model';

export const REPORT_QUERY_KEYS = {
  all: ['report'] as const,
  status: () =>
    queryOptions<ReportStatus>({ queryKey: [...REPORT_QUERY_KEYS.all, 'status'] }).queryKey,
  lists: () => [...REPORT_QUERY_KEYS.all, 'list'] as const,
  list: ({ type }: { type: ReportType }) =>
    queryOptions<InfiniteData<AiReportPage, number | undefined>>({
      queryKey: [...REPORT_QUERY_KEYS.lists(), { type }],
    }).queryKey,
  detail: ({ reportId }: { reportId: number }) =>
    queryOptions<AiReport>({ queryKey: [...REPORT_QUERY_KEYS.all, 'detail', { reportId }] })
      .queryKey,
} as const;
